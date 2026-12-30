export type BackgroundRemovalService =
  | "api4ai" | "cutmatte" | "photoroom" | "shortpixel" | "removebg" | "rembg";

interface RemoveBgApiOptions {
  /** "preview" (default, up to 0.25 megapixels), "medium", "hd", "full" or "auto". rembg always returns the full size. */
  size?: "preview" | "small" | "regular" | "medium" | "full" | "auto" | "hd" | "4k" | any;
  /** What the picture shows. Default "auto". */
  type?: "auto" | "person" | "product" | "car" | any;
  /** "auto" (default) gives a PNG when the result has transparent parts and a JPG otherwise. */
  format?: "auto" | "png" | "jpg" | "webp" | "zip";
  /** "10%" to "100%", or "original" (default). */
  scale?: string;
  /** "original" (default), "center", one percentage, or two: horizontal and vertical. */
  position?: string;
  /** Where to save the result. It is also in `base64img`. */
  outputFile?: string;
  /** "x1 y1 x2 y2" in px or %. Only this region can be foreground. */
  roi?: string;
  /** Cut off the empty space around the subject. Default false. */
  crop?: boolean;
  /** Margin around the cropped subject, for example "30px" or "10%". */
  crop_margin?: string;
  /** Solid background: a hex code such as "81d4fa", or a color name. */
  bg_color?: string;
  /** Address of a background picture. */
  bg_image_url?: string;
  /** "rgba" (default) or "alpha" for the mask only. */
  channels?: string;
  /** Artificial shadow, for car photos. */
  add_shadow?: boolean;
  shadow_type?: string;
  shadow_opacity?: string | number;
}

interface RemoveBgOptions extends RemoveBgApiOptions {
  /** The key from the service you chose. rembg on your own machine needs none. */
  apiKey?: string;
  /** Which service does the work. Falls back to the BACKGROUND_REMOVAL_SERVICE environment variable. */
  service?: BackgroundRemovalService;
  /** Full address of another service that takes remove.bg requests, or of your own rembg server. Falls back to BACKGROUND_REMOVAL_ENDPOINT. */
  endpoint?: string;
}

export interface RemoveBgUrlOptions extends RemoveBgOptions {
  url: string;
}

export interface RemoveBgBase64Options extends RemoveBgOptions {
  base64img: string;
}

export interface RemoveBgFileOptions extends RemoveBgOptions {
  path: string;
}

export interface RemoveBgResult {
  /** The result as a base64 string. */
  base64img: string;
  /** What the call cost, in the service's own credits. Photoroom and rembg don't say. */
  creditsCharged: number;
  detectedType: "product" | "person" | "animal" | "car" | "other" | any;
  resultWidth: number;
  resultHeight: number;
  rateLimit: number;
  rateLimitRemaining: number;
  /** Unix timestamp. */
  rateLimitReset: number;
  /** Seconds to wait, only present when the rate limit was exceeded. */
  retryAfter?: number;
}

/** Failed calls reject with an array of these. */
export interface RemoveBgError {
  title: string;
  code?: string;
  detail?: string;
}

export function removeBackgroundFromImageUrl(options: RemoveBgUrlOptions): Promise<RemoveBgResult>;
export function removeBackgroundFromImageFile(options: RemoveBgFileOptions): Promise<RemoveBgResult>;
export function removeBackgroundFromImageBase64(options: RemoveBgBase64Options): Promise<RemoveBgResult>;
