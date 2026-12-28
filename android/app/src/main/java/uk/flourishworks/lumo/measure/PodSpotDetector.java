package uk.flourishworks.lumo.measure;

import java.nio.ByteBuffer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;

/**
 * Lightweight, zero-allocation-per-pixel YUV_420_888 bright-spot detector tuned
 * for BlazePods flashing cyan (~40% brightness).
 *
 * Pure Java (no Android framework calls) so it can be unit-tested on the JVM.
 *
 * Why cyan chroma + halo sampling:
 * - A lit pod's very centre often clips near white on phone cameras, while its
 *   polycarbonate rim / 1-2 grid-cell halo keeps strong BT.601 cyan chroma
 *   (high U, low V).
 * - Warm tungsten lamps have low U and high V (chroma = 0).
 * - Neutral white windows / ceiling lights have U ~= 128, V ~= 128 (chroma ~= 0).
 * - Local prominence (luma minus local background ring) rejects flat cyan walls.
 */
public final class PodSpotDetector {
    public static final class Spot {
        /** Normalized coordinates in camera sensor image space [0..1]. */
        public final float imgU;
        public final float imgV;
        /** Peak luma [0..255]. */
        public final int luma;
        /** Cyan colour match score [0..1]. */
        public final float chroma;
        /** Internal ranking score used for non-maximum suppression. */
        final float rank;

        public Spot(float imgU, float imgV, int luma, float chroma, float rank) {
            this.imgU = imgU;
            this.imgV = imgV;
            this.luma = luma;
            this.chroma = chroma;
            this.rank = rank;
        }
    }

    private PodSpotDetector() {}

    /**
     * Computes BT.601 cyan match score [0..1] for raw unsigned U and V bytes [0..255].
     * Cyan sits at high U (>128) and low V (<128). Warm amber/red lamps sit at low U, high V.
     */
    public static float cyanChromaScore(int u, int v) {
        int uPos = u - 128;
        int vNeg = 128 - v;
        if (uPos <= 2 && vNeg <= 2) {
            return 0f;
        }
        // Reject strong warm/magenta tint where either channel goes sharply the wrong way
        if (uPos < -8 || vNeg < -8) {
            return 0f;
        }
        float raw = (Math.max(0, uPos) + Math.max(0, vNeg)) / 96.0f;
        return raw >= 1.0f ? 1.0f : raw;
    }

    /** Middle of the joined up bright patch around a cell, weighted by brightness. */
    static float[] patchCentre(int[] luma, int gw, int gh, int gx, int gy) {
        final int floor = Math.max(110, luma[gy * gw + gx] - 45);
        final int limit = Math.max(16, gw * gh / 12);
        final boolean[] seen = new boolean[gw * gh];
        final int[] queue = new int[limit];
        int head = 0, tail = 0;
        queue[tail++] = gy * gw + gx;
        seen[gy * gw + gx] = true;
        double sum = 0, sx = 0, sy = 0;
        while (head < tail) {
            final int at = queue[head++];
            final int x = at % gw, y = at / gw;
            final double w = luma[at] - floor + 1;
            sum += w;
            sx += w * x;
            sy += w * y;
            for (int d = 0; d < 4; d++) {
                final int nx = x + (d == 0 ? 1 : d == 1 ? -1 : 0), ny = y + (d == 2 ? 1 : d == 3 ? -1 : 0);
                if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
                final int n = ny * gw + nx;
                if (seen[n] || luma[n] < floor || tail >= limit) continue;
                seen[n] = true;
                queue[tail++] = n;
            }
        }
        return new float[] { (float) (sx / sum), (float) (sy / sum) };
    }

    /**
     * Scans a YUV_420_888 frame on a coarse grid (`stridePx`, typically 4) and returns up to
     * `maxSpots` non-maximum-suppressed candidate spots.
     */
    public static List<Spot> detectCyanSpots(
            ByteBuffer yBuf,
            int yRowStride,
            int yPixelStride,
            ByteBuffer uBuf,
            ByteBuffer vBuf,
            int uvRowStride,
            int uvPixelStride,
            int width,
            int height,
            int stridePx,
            int maxSpots
    ) {
        if (width < 16 || height < 16 || stridePx < 1 || maxSpots < 1) {
            return Collections.emptyList();
        }

        final int gw = width / stridePx;
        final int gh = height / stridePx;
        if (gw < 5 || gh < 5) {
            return Collections.emptyList();
        }

        final int[] lumaGrid = new int[gw * gh];
        final float[] chromaGrid = new float[gw * gh];

        final int yCap = yBuf.limit();
        final int uCap = uBuf.limit();
        final int vCap = vBuf.limit();

        for (int gy = 0; gy < gh; gy++) {
            final int py = gy * stridePx;
            final int yRowOffset = py * yRowStride;
            final int uvRowOffset = (py >> 1) * uvRowStride;
            final int gridRow = gy * gw;

            for (int gx = 0; gx < gw; gx++) {
                final int px = gx * stridePx;
                final int yIdx = yRowOffset + px * yPixelStride;
                final int uvIdx = uvRowOffset + (px >> 1) * uvPixelStride;

                int yVal = (yIdx >= 0 && yIdx < yCap) ? (yBuf.get(yIdx) & 0xFF) : 0;
                int uVal = (uvIdx >= 0 && uvIdx < uCap) ? (uBuf.get(uvIdx) & 0xFF) : 128;
                int vVal = (uvIdx >= 0 && uvIdx < vCap) ? (vBuf.get(uvIdx) & 0xFF) : 128;

                lumaGrid[gridRow + gx] = yVal;
                chromaGrid[gridRow + gx] = cyanChromaScore(uVal, vVal);
            }
        }

        final List<Spot> candidates = new ArrayList<>();
        final int minLuma = 125;
        final int minProminence = 22;

        // Interior scan (leave 2-cell border for halo + background ring)
        for (int gy = 2; gy < gh - 2; gy++) {
            final int row = gy * gw;
            for (int gx = 2; gx < gw - 2; gx++) {
                final int y = lumaGrid[row + gx];
                if (y < minLuma) continue;

                // Must be a local luma maximum in 3x3 neighbourhood (allow ties on left/top only)
                if (y < lumaGrid[row + gx - 1]
                        || y <= lumaGrid[row + gx + 1]
                        || y < lumaGrid[row - gw + gx]
                        || y <= lumaGrid[row + gw + gx]
                        || y < lumaGrid[row - gw + gx - 1]
                        || y < lumaGrid[row - gw + gx + 1]
                        || y <= lumaGrid[row + gw + gx - 1]
                        || y <= lumaGrid[row + gw + gx + 1]) {
                    continue;
                }

                // Estimate local background from 4 ring points 2 grid cells out
                int bg = (lumaGrid[row - 2 * gw + gx]
                        + lumaGrid[row + 2 * gw + gx]
                        + lumaGrid[row + gx - 2]
                        + lumaGrid[row + gx + 2]) >> 2;
                int prominence = y - bg;
                if (prominence < minProminence && y < 235) {
                    continue;
                }

                // Sample maximum cyan chroma across the core + 1-cell halo
                // (catches saturated white core surrounded by cyan polycarbonate rim)
                float maxChroma = 0f;
                for (int dy = -1; dy <= 1; dy++) {
                    final int cRow = (gy + dy) * gw;
                    for (int dx = -1; dx <= 1; dx++) {
                        float c = chromaGrid[cRow + gx + dx];
                        if (c > maxChroma) maxChroma = c;
                    }
                }

                // Require either meaningful cyan chroma OR a very prominent localized spot
                // (temporal correlation in JS still rejects white lamps, but chroma boosts ranking)
                if (maxChroma < 0.08f && prominence < 55) {
                    continue;
                }

                float rank = (y / 255.0f)
                        * (0.25f + 0.75f * maxChroma)
                        * (0.4f + 0.6f * Math.min(1.0f, prominence / 100.0f));

                // The maximum sits on one edge of a washed out patch, so aim at the middle of the whole patch.
                float[] mid = patchCentre(lumaGrid, gw, gh, gx, gy);
                float imgU = (mid[0] * stridePx + 0.5f) / (float) width;
                float imgV = (mid[1] * stridePx + 0.5f) / (float) height;
                candidates.add(new Spot(imgU, imgV, y, maxChroma, rank));
            }
        }

        if (candidates.isEmpty()) {
            return Collections.emptyList();
        }

        Collections.sort(candidates, new Comparator<Spot>() {
            @Override
            public int compare(Spot a, Spot b) {
                return Float.compare(b.rank, a.rank);
            }
        });

        // Non-maximum suppression in normalized image space (~5% of frame radius)
        final float minSepSq = 0.05f * 0.05f;
        final List<Spot> kept = new ArrayList<>(Math.min(maxSpots, candidates.size()));
        for (Spot s : candidates) {
            boolean tooClose = false;
            for (Spot k : kept) {
                float du = s.imgU - k.imgU;
                float dv = s.imgV - k.imgV;
                if (du * du + dv * dv < minSepSq) {
                    tooClose = true;
                    break;
                }
            }
            if (!tooClose) {
                kept.add(s);
                if (kept.size() >= maxSpots) break;
            }
        }

        return kept;
    }
}
