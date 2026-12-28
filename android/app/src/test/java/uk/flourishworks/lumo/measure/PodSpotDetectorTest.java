package uk.flourishworks.lumo.measure;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.nio.ByteBuffer;
import java.util.List;
import org.junit.Test;

public class PodSpotDetectorTest {

    private static class YuvFrame {
        final int w;
        final int h;
        final ByteBuffer y;
        final ByteBuffer u;
        final ByteBuffer v;

        YuvFrame(int w, int h) {
            this.w = w;
            this.h = h;
            this.y = ByteBuffer.allocate(w * h);
            this.u = ByteBuffer.allocate((w / 2) * (h / 2));
            this.v = ByteBuffer.allocate((w / 2) * (h / 2));
            // Dim neutral room floor baseline (Y=45, U=128, V=128)
            for (int i = 0; i < w * h; i++) y.put(i, (byte) 45);
            for (int i = 0; i < (w / 2) * (h / 2); i++) {
                u.put(i, (byte) 128);
                v.put(i, (byte) 128);
            }
        }

        void drawDisc(int cx, int cy, int r, int yVal, int uVal, int vVal) {
            for (int py = Math.max(0, cy - r); py <= Math.min(h - 1, cy + r); py++) {
                for (int px = Math.max(0, cx - r); px <= Math.min(w - 1, cx + r); px++) {
                    int dx = px - cx;
                    int dy = py - cy;
                    if (dx * dx + dy * dy <= r * r) {
                        y.put(py * w + px, (byte) yVal);
                        int uvIdx = (py / 2) * (w / 2) + (px / 2);
                        u.put(uvIdx, (byte) uVal);
                        v.put(uvIdx, (byte) vVal);
                    }
                }
            }
        }
    }

    @Test
    public void cyanChromaRejectsWarmLampAndWhiteWindow() {
        assertEquals(0f, PodSpotDetector.cyanChromaScore(128, 128), 0.001f); // neutral white
        assertEquals(0f, PodSpotDetector.cyanChromaScore(95, 165), 0.001f);  // warm tungsten lamp
        assertTrue(PodSpotDetector.cyanChromaScore(175, 85) > 0.8f);         // strong cyan pod
    }

    @Test
    public void detectsCyanPodAboveWarmLampAndWhiteWindow() {
        YuvFrame f = new YuvFrame(160, 120);

        // Warm tungsten lamp on the left (very bright, warm amber chroma)
        f.drawDisc(32, 30, 8, 250, 92, 168);

        // Neutral daylight window at top-right (very bright, flat neutral chroma)
        f.drawDisc(128, 28, 10, 248, 128, 128);

        // Cyan BlazePod near centre-bottom: bright slightly clipped core + strong cyan rim halo
        f.drawDisc(84, 84, 7, 195, 178, 84);
        f.drawDisc(84, 84, 3, 245, 145, 112);

        List<PodSpotDetector.Spot> spots = PodSpotDetector.detectCyanSpots(
                f.y, f.w, 1,
                f.u, f.v, f.w / 2, 1,
                f.w, f.h,
                4,
                6
        );

        assertFalse("Should detect at least the cyan pod", spots.isEmpty());
        PodSpotDetector.Spot top = spots.get(0);
        // Top-ranked spot MUST be the cyan pod around (84/160=0.525, 84/120=0.70), not the brighter lamp
        assertEquals(84f / 160f, top.imgU, 0.06f);
        assertEquals(84f / 120f, top.imgV, 0.06f);
        assertTrue("Cyan pod should have strong cyan chroma", top.chroma > 0.6f);
    }

    @Test
    public void ignoresDarkEmptyRoom() {
        YuvFrame f = new YuvFrame(160, 120);
        List<PodSpotDetector.Spot> spots = PodSpotDetector.detectCyanSpots(
                f.y, f.w, 1,
                f.u, f.v, f.w / 2, 1,
                f.w, f.h,
                4,
                6
        );
        assertTrue(spots.isEmpty());
    }

    @Test
    public void aimsAtTheMiddleOfAWashedOutPatch() {
        int gw = 40, gh = 30;
        int[] luma = new int[gw * gh];
        for (int y = 0; y < gh; y++) for (int x = 0; x < gw; x++) luma[y * gw + x] = Math.hypot(x - 20, y - 15) <= 5 ? 255 : 60;
        float[] mid = PodSpotDetector.patchCentre(luma, gw, gh, 23, 19);
        org.junit.Assert.assertEquals(20f, mid[0], 0.3f);
        org.junit.Assert.assertEquals(15f, mid[1], 0.3f);
    }
}
