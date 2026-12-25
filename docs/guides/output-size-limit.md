# Limit the size of each converted file

For a picture, choose **Under … MB**. For KB, or for a video, choose **Change…** and
enable **Limit output file size**. Enter a maximum in KB or MB. Units are decimal:
1 KB = 1,000 bytes and 1 MB = 1,000,000 bytes. Limits range from 1 KB to
100 GB. The limit applies separately to each selected file of the same media
kind; it is not a total batch allowance. Turn the checkbox off to restore
ordinary quality-based conversion.

Same-format conversion works too: choose JPEG for a JPEG source, or MP4 for an
MP4 source. Keep numeric suffix collision handling to save a separate file.
The source is never overwritten.

JPEG, WebP and AVIF try progressively lower encoding quality, starting at the
selected quality, for at most seven attempts. AVIF output requires a
compatible local media engine, as reported by the capability registry. The
built-in engine supports JPEG and WebP size fitting without FFmpeg. PNG uses stronger
lossless compression; PNG and ICO cannot discard pixel detail to fit a limit.
If a lossless result is too large, choose smaller dimensions or another format.

MP4 and WebM use the full source duration to budget video and audio bitrate,
including every mapped audio track. They reserve an estimated allowance for
container overhead and may encode up to four times. This can reduce audio as
well as video quality. Bitrate estimates do not guarantee a file size; Morflo
measures the finished result before saving it.

While encoding, **Fitting size** stays indeterminate: finishing one attempt
does not mean the result fits yet. A success receipt appears only after size
and format verification.

The requested dimensions, duration, metadata policy, animation consent and
mapped streams remain in effect. Morflo does not silently resize or trim to
meet a byte limit. Very small limits may be impossible, particularly with
large images, long videos, multiple audio tracks or substantial metadata.

Only verified results within the maximum are published. An unreachable limit
produces an actionable error and removes the temporary output. Increase the
limit or change dimensions/format before retrying. Temporary encodes can exceed
the limit before verification, so normal free-space requirements still apply.
Cancellation remains available between attempts and during media-engine work.

GIF byte limits are not offered yet. Choosing GIF clears an existing video
limit; use its width, frame rate and selected range controls instead.
