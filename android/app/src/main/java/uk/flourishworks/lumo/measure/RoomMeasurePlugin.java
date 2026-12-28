package uk.flourishworks.lumo.measure;

import android.Manifest;
import android.app.Activity;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.media.Image;
import android.net.Uri;
import android.opengl.GLSurfaceView;
import android.opengl.Matrix;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.view.Surface;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import android.widget.FrameLayout;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.ar.core.ArCoreApk;
import com.google.ar.core.Camera;
import com.google.ar.core.Config;
import com.google.ar.core.Coordinates2d;
import com.google.ar.core.DepthPoint;
import com.google.ar.core.Frame;
import com.google.ar.core.HitResult;
import com.google.ar.core.InstantPlacementPoint;
import com.google.ar.core.Plane;
import com.google.ar.core.Point;
import com.google.ar.core.Pose;
import com.google.ar.core.RecordingConfig;
import com.google.ar.core.RecordingStatus;
import com.google.ar.core.Session;
import com.google.ar.core.Trackable;
import com.google.ar.core.TrackingFailureReason;
import com.google.ar.core.TrackingState;
import com.google.ar.core.exceptions.CameraNotAvailableException;
import com.google.ar.core.exceptions.NotYetAvailableException;
import com.google.ar.core.exceptions.PlaybackFailedException;
import com.google.ar.core.exceptions.RecordingFailedException;
import com.google.ar.core.exceptions.UnavailableApkTooOldException;
import com.google.ar.core.exceptions.UnavailableArcoreNotInstalledException;
import com.google.ar.core.exceptions.UnavailableDeviceNotCompatibleException;
import com.google.ar.core.exceptions.UnavailableSdkTooOldException;
import com.google.ar.core.exceptions.UnavailableUserDeclinedInstallationException;
import java.io.File;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Capacitor 8 plugin for Lumo "Measure the room" & Step 6 floor guidance.
 *
 * Architecture:
 * - Mounts a GLSurfaceView at index 0 inside the WebView's parent ViewGroup in MainActivity,
 *   and sets WebView background to transparent.
 * - Because MainActivity stays active and unpaused, JavaScript timers and BLE writes to
 *   BlazePods keep running uninterrupted while ARCore renders the live camera and analyzes frames.
 * - Supports ARCore RecordingConfig (to save an MP4 room dataset for offline tuning) and
 *   playbackUri (to replay a recorded dataset).
 */
@CapacitorPlugin(
        name = "RoomMeasure",
        permissions = {
                @Permission(alias = "camera", strings = { Manifest.permission.CAMERA })
        }
)
public class RoomMeasurePlugin extends Plugin implements CameraRenderer.FrameDelegate {
    private static final String TAG = "RoomMeasurePlugin";
    private static final long FRAME_EMIT_INTERVAL_MS = 65L; // ~15 Hz to JS

    private static final class TrackedTarget {
        final String id;
        final float x;
        final float y;
        final float z;

        TrackedTarget(String id, float x, float y, float z) {
            this.id = id;
            this.x = x;
            this.y = y;
            this.z = z;
        }
    }

    private static final class PendingHitTest {
        final float u;
        final float v;
        final PluginCall call;

        PendingHitTest(float u, float v, PluginCall call) {
            this.u = u;
            this.v = v;
            this.call = call;
        }
    }

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final Object sessionLock = new Object();
    private final AtomicReference<List<TrackedTarget>> trackedTargets =
            new AtomicReference<>(new ArrayList<TrackedTarget>());
    private final AtomicReference<PendingHitTest> pendingHitTest = new AtomicReference<>(null);

    private volatile Session session = null;
    private volatile boolean sessionRunning = false;
    private volatile boolean viewportDirty = false;
    private volatile int viewportWidth = 1;
    private volatile int viewportHeight = 1;
    private volatile int cameraTextureId = -1;
    private volatile boolean textureBound = false;
    private volatile long lastEmitUptimeMs = 0L;
    private volatile String activeRecordingPath = null;

    private GLSurfaceView glSurfaceView = null;
    private Drawable savedWebViewBackground = null;
    private Drawable savedParentBackground = null;
    private Drawable savedWindowBackground = null;
    private boolean userRequestedInstall = true;

    @PluginMethod
    public void canMeasure(PluginCall call) {
        checkAvailabilityAsync(call, 0);
    }

    private void checkAvailabilityAsync(final PluginCall call, final int attempt) {
        ArCoreApk.Availability avail = ArCoreApk.getInstance().checkAvailability(getContext());
        if (avail.isTransient() && attempt < 5) {
            mainHandler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    checkAvailabilityAsync(call, attempt + 1);
                }
            }, 140L);
            return;
        }

        String support;
        if (avail == ArCoreApk.Availability.SUPPORTED_INSTALLED) {
            support = "yes";
        } else if (avail == ArCoreApk.Availability.SUPPORTED_NOT_INSTALLED
                || avail == ArCoreApk.Availability.SUPPORTED_APK_TOO_OLD) {
            support = "needs-install";
        } else {
            support = "no";
        }

        JSObject ret = new JSObject();
        ret.put("support", support);
        call.resolve(ret);
    }

    @PluginMethod
    public void ensureReady(PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            requestPermissionForAlias("camera", call, "cameraPermissionCallback");
            return;
        }
        checkArCoreInstall(call);
    }

    @PermissionCallback
    private void cameraPermissionCallback(PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("ready", false);
            ret.put("reason", "camera-denied");
            call.resolve(ret);
            return;
        }
        checkArCoreInstall(call);
    }

    private void checkArCoreInstall(final PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null) {
            JSObject ret = new JSObject();
            ret.put("ready", false);
            ret.put("reason", "no-activity");
            call.resolve(ret);
            return;
        }

        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    ArCoreApk.InstallStatus status =
                            ArCoreApk.getInstance().requestInstall(activity, userRequestedInstall);
                    if (status == ArCoreApk.InstallStatus.INSTALL_REQUESTED) {
                        userRequestedInstall = false;
                        JSObject ret = new JSObject();
                        ret.put("ready", false);
                        ret.put("reason", "install-requested");
                        call.resolve(ret);
                        return;
                    }
                    JSObject ret = new JSObject();
                    ret.put("ready", true);
                    call.resolve(ret);
                } catch (UnavailableUserDeclinedInstallationException e) {
                    JSObject ret = new JSObject();
                    ret.put("ready", false);
                    ret.put("reason", "install-declined");
                    call.resolve(ret);
                } catch (UnavailableDeviceNotCompatibleException e) {
                    JSObject ret = new JSObject();
                    ret.put("ready", false);
                    ret.put("reason", "unsupported");
                    call.resolve(ret);
                } catch (Exception e) {
                    Log.w(TAG, "ARCore install check failed", e);
                    JSObject ret = new JSObject();
                    ret.put("ready", false);
                    ret.put("reason", "error");
                    call.resolve(ret);
                }
            }
        });
    }

    @PluginMethod
    public void startSession(final PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            call.reject("camera-denied");
            return;
        }

        final boolean shouldRecord = Boolean.TRUE.equals(call.getBoolean("record", false));
        final String playbackUriStr = call.getString("playbackUri");
        final Activity activity = getActivity();
        if (activity == null) {
            call.reject("no-activity");
            return;
        }

        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    teardownInternal(false);

                    Session newSession = new Session(activity);
                    if (playbackUriStr != null && !playbackUriStr.isEmpty()) {
                        newSession.setPlaybackDatasetUri(Uri.parse(playbackUriStr));
                    }

                    Config config = new Config(newSession);
                    config.setPlaneFindingMode(Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL);
                    config.setUpdateMode(Config.UpdateMode.LATEST_CAMERA_IMAGE);
                    config.setFocusMode(Config.FocusMode.AUTO);
                    config.setInstantPlacementMode(Config.InstantPlacementMode.LOCAL_Y_UP);
                    boolean depthSupported = newSession.isDepthModeSupported(Config.DepthMode.AUTOMATIC);
                    config.setDepthMode(depthSupported ? Config.DepthMode.AUTOMATIC : Config.DepthMode.DISABLED);
                    newSession.configure(config);

                    String recPath = null;
                    if (shouldRecord && (playbackUriStr == null || playbackUriStr.isEmpty())) {
                        recPath = startRecordingDataset(activity, newSession);
                    }

                    synchronized (sessionLock) {
                        session = newSession;
                        cameraTextureId = -1;
                        textureBound = false;
                        viewportDirty = true;
                        activeRecordingPath = recPath;
                        sessionRunning = true;
                    }

                    attachCameraSurface(activity);
                    newSession.resume();
                    if (glSurfaceView != null) {
                        glSurfaceView.onResume();
                    }

                    JSObject ret = new JSObject();
                    ret.put("started", true);
                    ret.put("depthSupported", depthSupported);
                    if (recPath != null) {
                        ret.put("recordingPath", recPath);
                    }
                    call.resolve(ret);
                } catch (UnavailableArcoreNotInstalledException | UnavailableApkTooOldException e) {
                    teardownInternal(false);
                    call.reject("needs-install", e);
                } catch (UnavailableDeviceNotCompatibleException | UnavailableSdkTooOldException e) {
                    teardownInternal(false);
                    call.reject("unsupported", e);
                } catch (CameraNotAvailableException e) {
                    teardownInternal(false);
                    call.reject("camera-busy", e);
                } catch (PlaybackFailedException | RecordingFailedException e) {
                    teardownInternal(false);
                    call.reject("recording-error", e);
                } catch (Exception e) {
                    Log.e(TAG, "Failed to start ARCore session", e);
                    teardownInternal(false);
                    call.reject("start-failed", e);
                }
            }
        });
    }

    private String startRecordingDataset(Activity activity, Session arSession) throws RecordingFailedException {
        File baseDir = activity.getExternalFilesDir(Environment.DIRECTORY_MOVIES);
        if (baseDir == null) {
            baseDir = activity.getFilesDir();
        }
        File dir = new File(baseDir, "lumo-recordings");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        String stamp = new SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(new Date());
        File outFile = new File(dir, "room-" + stamp + ".mp4");
        RecordingConfig rc = new RecordingConfig(arSession)
                .setMp4DatasetUri(Uri.fromFile(outFile))
                .setAutoStopOnPause(true);
        arSession.startRecording(rc);
        return outFile.getAbsolutePath();
    }

    private void attachCameraSurface(Activity activity) {
        WebView webView = getBridge().getWebView();
        if (webView == null || !(webView.getParent() instanceof ViewGroup)) {
            return;
        }
        ViewGroup parent = (ViewGroup) webView.getParent();

        savedWebViewBackground = webView.getBackground();
        savedParentBackground = parent.getBackground();
        if (activity.getWindow() != null && activity.getWindow().getDecorView() != null) {
            savedWindowBackground = activity.getWindow().getDecorView().getBackground();
            activity.getWindow().setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
        }
        parent.setBackgroundColor(Color.TRANSPARENT);
        webView.setBackgroundColor(Color.TRANSPARENT);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        GLSurfaceView surfaceView = new GLSurfaceView(activity);
        surfaceView.setZOrderOnTop(false);
        surfaceView.setPreserveEGLContextOnPause(true);
        surfaceView.setEGLContextClientVersion(2);
        surfaceView.setEGLConfigChooser(8, 8, 8, 8, 16, 0);
        surfaceView.setRenderer(new CameraRenderer(this));
        surfaceView.setRenderMode(GLSurfaceView.RENDERMODE_CONTINUOUSLY);
        surfaceView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        parent.addView(surfaceView, 0);
        webView.bringToFront();
        glSurfaceView = surfaceView;
    }

    @PluginMethod
    public void stopSession(final PluginCall call) {
        final Activity activity = getActivity();
        if (activity == null) {
            teardownInternal(false);
            JSObject ret = new JSObject();
            ret.put("stopped", true);
            call.resolve(ret);
            return;
        }

        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                String recPath = activeRecordingPath;
                teardownInternal(false);
                JSObject ret = new JSObject();
                ret.put("stopped", true);
                if (recPath != null) {
                    ret.put("recordingPath", recPath);
                }
                call.resolve(ret);
            }
        });
    }

    @PluginMethod
    public void setTrackedTargets(PluginCall call) {
        JSArray arr = call.getArray("targets");
        List<TrackedTarget> next = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                try {
                    JSONObject o = arr.getJSONObject(i);
                    String id = o.optString("id", "");
                    if (id.isEmpty()) continue;
                    next.add(new TrackedTarget(
                            id,
                            (float) o.optDouble("x", 0.0),
                            (float) o.optDouble("y", 0.0),
                            (float) o.optDouble("z", 0.0)
                    ));
                } catch (JSONException ignored) {
                    // skip malformed target
                }
            }
        }
        trackedTargets.set(next);
        call.resolve();
    }

    @PluginMethod
    public void hitTestScreen(PluginCall call) {
        if (!sessionRunning) {
            JSObject ret = new JSObject();
            ret.put("hit", false);
            call.resolve(ret);
            return;
        }
        float u = call.getFloat("u", 0.5f);
        float v = call.getFloat("v", 0.5f);
        PendingHitTest prev = pendingHitTest.getAndSet(new PendingHitTest(u, v, call));
        if (prev != null) {
            JSObject ret = new JSObject();
            ret.put("hit", false);
            prev.call.resolve(ret);
        }
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        if (sessionRunning) {
            teardownInternal(true);
        }
    }

    @Override
    protected void handleOnDestroy() {
        teardownInternal(false);
        super.handleOnDestroy();
    }

    private void teardownInternal(boolean emitInterrupted) {
        boolean wasRunning;
        Session toClose;
        synchronized (sessionLock) {
            wasRunning = sessionRunning;
            sessionRunning = false;
            toClose = session;
            session = null;
            cameraTextureId = -1;
            textureBound = false;
            activeRecordingPath = null;
        }

        PendingHitTest pending = pendingHitTest.getAndSet(null);
        if (pending != null) {
            JSObject ret = new JSObject();
            ret.put("hit", false);
            pending.call.resolve(ret);
        }

        if (glSurfaceView != null) {
            try {
                glSurfaceView.onPause();
            } catch (Exception ignored) {}
            ViewGroup parent = (ViewGroup) glSurfaceView.getParent();
            if (parent != null) {
                parent.removeView(glSurfaceView);
            }
            glSurfaceView = null;
        }

        if (toClose != null) {
            try {
                if (toClose.getRecordingStatus() == RecordingStatus.OK) {
                    toClose.stopRecording();
                }
            } catch (Exception ignored) {}
            try {
                toClose.pause();
            } catch (Exception ignored) {}
            try {
                toClose.close();
            } catch (Exception ignored) {}
        }

        WebView webView = getBridge() != null ? getBridge().getWebView() : null;
        if (webView != null) {
            if (savedWebViewBackground != null) {
                webView.setBackground(savedWebViewBackground);
                savedWebViewBackground = null;
            } else {
                webView.setBackgroundColor(Color.parseColor("#0D0D0F"));
            }
            if (webView.getParent() instanceof ViewGroup) {
                ViewGroup parent = (ViewGroup) webView.getParent();
                if (savedParentBackground != null) {
                    parent.setBackground(savedParentBackground);
                    savedParentBackground = null;
                }
            }
        }
        Activity activity = getActivity();
        if (activity != null && activity.getWindow() != null && savedWindowBackground != null) {
            activity.getWindow().setBackgroundDrawable(savedWindowBackground);
            savedWindowBackground = null;
        }

        if (emitInterrupted && wasRunning) {
            JSObject payload = new JSObject();
            payload.put("reason", "paused");
            notifyListeners("interrupted", payload);
        }
    }

    // ---- CameraRenderer.FrameDelegate (runs on GL thread) ----

    @Override
    public void onSurfaceReady(int textureId) {
        synchronized (sessionLock) {
            cameraTextureId = textureId;
            textureBound = false;
        }
    }

    @Override
    public void onViewportChanged(int width, int height) {
        synchronized (sessionLock) {
            viewportWidth = width;
            viewportHeight = height;
            viewportDirty = true;
        }
    }

    @Override
    public Frame onAcquireFrame() {
        Session s;
        boolean needBind;
        boolean needGeometry;
        int texId;
        int vw;
        int vh;
        synchronized (sessionLock) {
            if (!sessionRunning || session == null) return null;
            s = session;
            needBind = !textureBound && cameraTextureId >= 0;
            needGeometry = viewportDirty;
            texId = cameraTextureId;
            vw = viewportWidth;
            vh = viewportHeight;
            if (needBind) textureBound = true;
            if (needGeometry) viewportDirty = false;
        }

        try {
            if (needBind) {
                s.setCameraTextureName(texId);
            }
            if (needGeometry) {
                int rotation = Surface.ROTATION_0;
                Activity act = getActivity();
                if (act != null && act.getDisplay() != null) {
                    rotation = act.getDisplay().getRotation();
                }
                s.setDisplayGeometry(rotation, vw, vh);
            }
            return s.update();
        } catch (CameraNotAvailableException e) {
            Log.w(TAG, "Camera became unavailable", e);
            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    teardownInternal(true);
                }
            });
            return null;
        } catch (Exception e) {
            Log.w(TAG, "ARCore update error", e);
            return null;
        }
    }

    @Override
    public void onFrameRendered(Frame frame, int vw, int vh) {
        if (!sessionRunning) return;

        // Handle any pending 1-tap manual pin request immediately on this frame
        PendingHitTest manual = pendingHitTest.getAndSet(null);
        if (manual != null) {
            resolveManualHit(frame, manual, vw, vh);
        }

        long nowUptime = SystemClock.uptimeMillis();
        if (nowUptime - lastEmitUptimeMs < FRAME_EMIT_INTERVAL_MS) {
            return;
        }
        lastEmitUptimeMs = nowUptime;

        Camera camera = frame.getCamera();
        TrackingState state = camera.getTrackingState();
        JSObject payload = new JSObject();
        payload.put("tMs", System.currentTimeMillis());

        String trackingStr = state == TrackingState.TRACKING
                ? "tracking"
                : state == TrackingState.PAUSED ? "limited" : "stopped";
        payload.put("tracking", trackingStr);
        payload.put("reason", mapTrackingReason(camera.getTrackingFailureReason()));

        Pose camPose = camera.getPose();
        if (state == TrackingState.TRACKING) {
            JSObject camObj = new JSObject();
            camObj.put("x", camPose.tx());
            camObj.put("y", camPose.ty());
            camObj.put("z", camPose.tz());
            // ARCore camera forward axis is -Z in camera local space
            float[] zAxis = camPose.getZAxis();
            float fwdX = -zAxis[0];
            float fwdZ = -zAxis[2];
            double yaw = Math.atan2(fwdX, -fwdZ);
            camObj.put("yaw", yaw);
            payload.put("camera", camObj);
        }

        // 1) Detect bright cyan peaks from CPU camera image
        JSArray peaksArr = new JSArray();
        Image image = null;
        try {
            image = frame.acquireCameraImage();
            Image.Plane[] planes = image.getPlanes();
            if (planes != null && planes.length >= 3) {
                List<PodSpotDetector.Spot> spots = PodSpotDetector.detectCyanSpots(
                        planes[0].getBuffer(),
                        planes[0].getRowStride(),
                        planes[0].getPixelStride(),
                        planes[1].getBuffer(),
                        planes[2].getBuffer(),
                        planes[1].getRowStride(),
                        planes[1].getPixelStride(),
                        image.getWidth(),
                        image.getHeight(),
                        4,
                        6
                );

                if (!spots.isEmpty()) {
                    float[] inCoords = new float[spots.size() * 2];
                    float[] outCoords = new float[spots.size() * 2];
                    for (int i = 0; i < spots.size(); i++) {
                        inCoords[i * 2] = spots.get(i).imgU;
                        inCoords[i * 2 + 1] = spots.get(i).imgV;
                    }
                    frame.transformCoordinates2d(
                            Coordinates2d.IMAGE_NORMALIZED,
                            inCoords,
                            Coordinates2d.VIEW_NORMALIZED,
                            outCoords
                    );

                    for (int i = 0; i < spots.size(); i++) {
                        PodSpotDetector.Spot sp = spots.get(i);
                        float u = outCoords[i * 2];
                        float v = outCoords[i * 2 + 1];
                        if (u < 0f || u > 1f || v < 0f || v > 1f) continue;

                        JSObject pObj = new JSObject();
                        pObj.put("u", u);
                        pObj.put("v", v);
                        pObj.put("luma", sp.luma);
                        pObj.put("chroma", sp.chroma);

                        if (state == TrackingState.TRACKING) {
                            BestHit hit = pickBestHit(frame, u * vw, v * vh);
                            if (hit != null) {
                                JSObject w = new JSObject();
                                w.put("x", hit.x);
                                w.put("y", hit.y);
                                w.put("z", hit.z);
                                pObj.put("world", w);
                                pObj.put("source", hit.source);
                                pObj.put("distM", hit.distM);
                            }
                        }
                        peaksArr.put(pObj);
                    }
                }
            }
        } catch (NotYetAvailableException ignored) {
            // Camera image not ready on early frames; totally normal
        } catch (Exception e) {
            Log.w(TAG, "Frame image analysis failed", e);
        } finally {
            if (image != null) {
                image.close();
            }
        }
        payload.put("peaks", peaksArr);

        // 2) Project any tracked 3D targets (pinned pods & Step 6 floor rings) to screen space
        List<TrackedTarget> targets = trackedTargets.get();
        if (state == TrackingState.TRACKING && targets != null && !targets.isEmpty()) {
            float[] viewMat = new float[16];
            float[] projMat = new float[16];
            float[] vpMat = new float[16];
            camera.getViewMatrix(viewMat, 0);
            camera.getProjectionMatrix(projMat, 0, 0.1f, 30.0f);
            Matrix.multiplyMM(vpMat, 0, projMat, 0, viewMat, 0);

            JSArray projArr = new JSArray();
            float[] worldPt = new float[4];
            float[] clipPt = new float[4];
            for (TrackedTarget t : targets) {
                worldPt[0] = t.x;
                worldPt[1] = t.y;
                worldPt[2] = t.z;
                worldPt[3] = 1.0f;
                Matrix.multiplyMV(clipPt, 0, vpMat, 0, worldPt, 0);

                boolean inFront = clipPt[3] > 0.05f;
                float ndcX = inFront ? (clipPt[0] / clipPt[3]) : 0f;
                float ndcY = inFront ? (clipPt[1] / clipPt[3]) : 0f;
                float u = (ndcX + 1.0f) * 0.5f;
                float v = (1.0f - ndcY) * 0.5f;

                float dx = t.x - camPose.tx();
                float dy = t.y - camPose.ty();
                float dz = t.z - camPose.tz();
                float distM = (float) Math.sqrt(dx * dx + dy * dy + dz * dz);

                JSObject item = new JSObject();
                item.put("id", t.id);
                item.put("u", u);
                item.put("v", v);
                item.put("inFront", inFront && u >= -0.15f && u <= 1.15f && v >= -0.15f && v <= 1.15f);
                item.put("distM", distM);
                projArr.put(item);
            }
            payload.put("projected", projArr);
        }

        notifyListeners("frame", payload);
    }

    private void resolveManualHit(Frame frame, PendingHitTest manual, int vw, int vh) {
        JSObject ret = new JSObject();
        if (frame.getCamera().getTrackingState() == TrackingState.TRACKING) {
            BestHit hit = pickBestHit(frame, manual.u * vw, manual.v * vh);
            if (hit != null) {
                ret.put("hit", true);
                ret.put("x", hit.x);
                ret.put("y", hit.y);
                ret.put("z", hit.z);
                ret.put("source", "manual");
                ret.put("distM", hit.distM);
                manual.call.resolve(ret);
                return;
            }
        }
        ret.put("hit", false);
        manual.call.resolve(ret);
    }

    private static final class BestHit {
        final float x;
        final float y;
        final float z;
        final float distM;
        final String source;

        BestHit(float x, float y, float z, float distM, String source) {
            this.x = x;
            this.y = y;
            this.z = z;
            this.distM = distM;
            this.source = source;
        }
    }

    /**
     * Picks the highest-reliability ARCore raycast hit at screen pixel (sx, sy):
     * DepthPoint > Plane (inside polygon) > oriented Point > InstantPlacementPoint.
     */
    private static BestHit pickBestHit(Frame frame, float sx, float sy) {
        List<HitResult> hits = frame.hitTest(sx, sy);
        BestHit best = null;
        int bestPriority = -1;

        for (HitResult hr : hits) {
            float dist = hr.getDistance();
            if (dist < 0.25f || dist > 18.0f) continue;

            Trackable tr = hr.getTrackable();
            int priority = -1;
            String source = null;

            if (tr instanceof DepthPoint) {
                priority = 4;
                source = "depth";
            } else if (tr instanceof Plane) {
                Plane plane = (Plane) tr;
                if (plane.getTrackingState() == TrackingState.TRACKING
                        && plane.isPoseInPolygon(hr.getHitPose())) {
                    priority = 3;
                    source = "plane";
                }
            } else if (tr instanceof Point) {
                Point pt = (Point) tr;
                if (pt.getOrientationMode() == Point.OrientationMode.ESTIMATED_SURFACE_NORMAL) {
                    priority = 2;
                    source = "point";
                }
            }

            if (priority > bestPriority) {
                Pose p = hr.getHitPose();
                bestPriority = priority;
                best = new BestHit(p.tx(), p.ty(), p.tz(), dist, source);
                if (priority == 4) break; // DepthPoint is top priority
            }
        }

        if (best != null) {
            return best;
        }

        // Fallback to Instant Placement (~2.0m estimate) while planes are still forming
        List<HitResult> instantHits = frame.hitTestInstantPlacement(sx, sy, 2.0f);
        for (HitResult hr : instantHits) {
            if (hr.getTrackable() instanceof InstantPlacementPoint) {
                Pose p = hr.getHitPose();
                return new BestHit(p.tx(), p.ty(), p.tz(), hr.getDistance(), "instant");
            }
        }
        return null;
    }

    private static String mapTrackingReason(TrackingFailureReason reason) {
        if (reason == null || reason == TrackingFailureReason.NONE) return "none";
        if (reason == TrackingFailureReason.INSUFFICIENT_LIGHT) return "dark";
        if (reason == TrackingFailureReason.EXCESSIVE_MOTION) return "fast";
        if (reason == TrackingFailureReason.INSUFFICIENT_FEATURES) return "features";
        return "init";
    }
}
