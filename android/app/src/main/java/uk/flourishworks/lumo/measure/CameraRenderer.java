package uk.flourishworks.lumo.measure;

import android.opengl.GLES11Ext;
import android.opengl.GLES20;
import android.opengl.GLSurfaceView;
import com.google.ar.core.Coordinates2d;
import com.google.ar.core.Frame;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.FloatBuffer;
import javax.microedition.khronos.egl.EGLConfig;
import javax.microedition.khronos.opengles.GL10;

/**
 * Minimal OpenGL ES 2.0 camera background renderer for ARCore.
 * Lives on a GLSurfaceView behind Capacitor's transparent WebView in the same Activity
 * so JavaScript timers and BLE writes keep running uninterrupted while the camera is open.
 */
final class CameraRenderer implements GLSurfaceView.Renderer {
    interface FrameDelegate {
        void onSurfaceReady(int textureId);
        void onViewportChanged(int width, int height);
        Frame onAcquireFrame();
        void onFrameRendered(Frame frame, int viewportWidth, int viewportHeight);
    }

    private static final String VERTEX_SHADER =
            "attribute vec4 a_Position;\n"
            + "attribute vec2 a_TexCoord;\n"
            + "varying vec2 v_TexCoord;\n"
            + "void main() {\n"
            + "  gl_Position = a_Position;\n"
            + "  v_TexCoord = a_TexCoord;\n"
            + "}\n";

    private static final String FRAGMENT_SHADER =
            "#extension GL_OES_EGL_image_external : require\n"
            + "precision mediump float;\n"
            + "varying vec2 v_TexCoord;\n"
            + "uniform samplerExternalOES s_Texture;\n"
            + "void main() {\n"
            + "  gl_FragColor = texture2D(s_Texture, v_TexCoord);\n"
            + "}\n";

    private static final float[] QUAD_COORDS = new float[] {
            -1.0f, -1.0f,
            +1.0f, -1.0f,
            -1.0f, +1.0f,
            +1.0f, +1.0f,
    };

    private final FrameDelegate delegate;
    private final FloatBuffer quadCoords;
    private final FloatBuffer quadTexCoords;
    private int textureId = -1;
    private int program = 0;
    private int positionAttr = -1;
    private int texCoordAttr = -1;
    private int textureUniform = -1;
    private int viewportWidth = 1;
    private int viewportHeight = 1;
    private boolean hasTexCoords = false;

    CameraRenderer(FrameDelegate delegate) {
        this.delegate = delegate;
        this.quadCoords = ByteBuffer.allocateDirect(QUAD_COORDS.length * 4)
                .order(ByteOrder.nativeOrder())
                .asFloatBuffer();
        this.quadCoords.put(QUAD_COORDS);
        this.quadCoords.position(0);

        this.quadTexCoords = ByteBuffer.allocateDirect(QUAD_COORDS.length * 4)
                .order(ByteOrder.nativeOrder())
                .asFloatBuffer();
    }

    @Override
    public void onSurfaceCreated(GL10 gl, EGLConfig config) {
        GLES20.glClearColor(0.05f, 0.05f, 0.06f, 1.0f);

        int[] textures = new int[1];
        GLES20.glGenTextures(1, textures, 0);
        textureId = textures[0];
        GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, textureId);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR);
        GLES20.glTexParameteri(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR);

        int vShader = compileShader(GLES20.GL_VERTEX_SHADER, VERTEX_SHADER);
        int fShader = compileShader(GLES20.GL_FRAGMENT_SHADER, FRAGMENT_SHADER);
        program = GLES20.glCreateProgram();
        GLES20.glAttachShader(program, vShader);
        GLES20.glAttachShader(program, fShader);
        GLES20.glLinkProgram(program);
        GLES20.glDeleteShader(vShader);
        GLES20.glDeleteShader(fShader);

        positionAttr = GLES20.glGetAttribLocation(program, "a_Position");
        texCoordAttr = GLES20.glGetAttribLocation(program, "a_TexCoord");
        textureUniform = GLES20.glGetUniformLocation(program, "s_Texture");

        hasTexCoords = false;
        delegate.onSurfaceReady(textureId);
    }

    @Override
    public void onSurfaceChanged(GL10 gl, int width, int height) {
        viewportWidth = Math.max(1, width);
        viewportHeight = Math.max(1, height);
        GLES20.glViewport(0, 0, viewportWidth, viewportHeight);
        hasTexCoords = false;
        delegate.onViewportChanged(viewportWidth, viewportHeight);
    }

    @Override
    public void onDrawFrame(GL10 gl) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT | GLES20.GL_DEPTH_BUFFER_BIT);

        Frame frame = delegate.onAcquireFrame();
        if (frame == null) {
            return;
        }

        if (!hasTexCoords || frame.hasDisplayGeometryChanged()) {
            quadCoords.position(0);
            quadTexCoords.position(0);
            frame.transformCoordinates2d(
                    Coordinates2d.OPENGL_NORMALIZED_DEVICE_COORDINATES,
                    quadCoords,
                    Coordinates2d.TEXTURE_NORMALIZED,
                    quadTexCoords
            );
            hasTexCoords = true;
        }

        if (frame.getTimestamp() != 0L) {
            GLES20.glDisable(GLES20.GL_DEPTH_TEST);
            GLES20.glDepthMask(false);

            GLES20.glUseProgram(program);
            GLES20.glActiveTexture(GLES20.GL_TEXTURE0);
            GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, textureId);
            GLES20.glUniform1i(textureUniform, 0);

            quadCoords.position(0);
            quadTexCoords.position(0);
            GLES20.glVertexAttribPointer(positionAttr, 2, GLES20.GL_FLOAT, false, 0, quadCoords);
            GLES20.glVertexAttribPointer(texCoordAttr, 2, GLES20.GL_FLOAT, false, 0, quadTexCoords);
            GLES20.glEnableVertexAttribArray(positionAttr);
            GLES20.glEnableVertexAttribArray(texCoordAttr);
            GLES20.glDrawArrays(GLES20.GL_TRIANGLE_STRIP, 0, 4);
            GLES20.glDisableVertexAttribArray(positionAttr);
            GLES20.glDisableVertexAttribArray(texCoordAttr);

            GLES20.glDepthMask(true);
            GLES20.glEnable(GLES20.GL_DEPTH_TEST);
        }

        delegate.onFrameRendered(frame, viewportWidth, viewportHeight);
    }

    private static int compileShader(int type, String source) {
        int shader = GLES20.glCreateShader(type);
        GLES20.glShaderSource(shader, source);
        GLES20.glCompileShader(shader);
        return shader;
    }
}
