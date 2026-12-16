import sharp from "sharp";

export type PreprocessImageOptions = {
  maxWidth?: number;
  maxHeight?: number;
  format?: "webp" | "jpeg" | "png";
  quality?: number;
  normalizeContrast?: boolean;
};

export type ImageQualityAssessment = {
  score: number; // 0..1
  issues: string[];
  width: number;
  height: number;
};

export type PreprocessedImage = {
  buffer: Buffer;
  contentType: string;
  width: number;
  height: number;
  size: number;
  quality: ImageQualityAssessment;
};

const FORMAT_CONTENT_TYPES = {
  webp: "image/webp",
  jpeg: "image/jpeg",
  png: "image/png",
} as const;

export async function assessImageQuality(
  input: Buffer
): Promise<ImageQualityAssessment> {
  const image = sharp(input).rotate();
  const [metadata, stats] = await Promise.all([image.metadata(), image.stats()]);

  const width = metadata.width ?? 0;
  const height = metadata.height ?? 0;
  const issues: string[] = [];
  let score = 1.0;

  if (width < 600 || height < 600) {
    issues.push("low_resolution");
    score -= 0.45;
  } else if (width < 900 || height < 900) {
    issues.push("moderate_resolution");
    score -= 0.15;
  }

  // Analyze luminance across RGB channels
  const channels = stats.channels.slice(0, 3);
  if (channels.length > 0) {
    const avgMean =
      channels.reduce((sum, ch) => sum + ch.mean, 0) / channels.length;
    const avgStdev =
      channels.reduce((sum, ch) => sum + ch.stdev, 0) / channels.length;

    if (avgMean < 55) {
      issues.push("too_dark");
      score -= 0.35;
    } else if (avgMean > 242) {
      issues.push("overexposed");
      score -= 0.35;
    }

    if (avgStdev < 18) {
      issues.push("low_contrast_or_blurry");
      score -= 0.35;
    }
  }

  return {
    score: Math.max(0, Math.min(1, Math.round(score * 100) / 100)),
    issues,
    width,
    height,
  };
}

/**
 * PRD 7.1 & FR-C4: Auto-rotate, resize longest side <= 1600px, normalize contrast,
 * compress, and return deterministic image quality score.
 */
export async function preprocessImage(
  input: Buffer,
  options: PreprocessImageOptions = {}
): Promise<PreprocessedImage> {
  const {
    maxWidth = 1600,
    maxHeight = 1600,
    format = "jpeg",
    quality = 82,
    normalizeContrast = true,
  } = options;

  const preQuality = await assessImageQuality(input);

  let pipeline = sharp(input)
    .rotate() // auto-orient from EXIF
    .resize({
      width: maxWidth,
      height: maxHeight,
      fit: "inside",
      withoutEnlargement: true,
    });

  if (normalizeContrast) {
    pipeline = pipeline.normalise();
  }

  if (format === "webp") {
    pipeline = pipeline.webp({ quality });
  } else if (format === "jpeg") {
    pipeline = pipeline.jpeg({ quality, mozjpeg: true });
  } else {
    pipeline = pipeline.png({ compressionLevel: 8 });
  }

  const { data, info } = await pipeline.toBuffer({ resolveWithObject: true });

  return {
    buffer: data,
    contentType: FORMAT_CONTENT_TYPES[format],
    width: info.width,
    height: info.height,
    size: info.size,
    quality: {
      ...preQuality,
      width: info.width,
      height: info.height,
    },
  };
}
