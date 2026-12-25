# Convert PNG to JPEG and WebP to PNG offline

These everyday image conversions work with Morflo's built-in engine. Your
media stays on your device and source files remain unchanged. See
[getting started](getting-started.md) for the current source checkpoint.

## PNG to JPEG

Add the PNG and choose **Easy to share**, which also fits a large picture within
1920 × 1920 px. For full dimensions, choose **Keep full size**, or **Change…** and
**JPEG**.

A see-through PNG starts with **Keep transparency**. JPEG cannot be see-through: if
you choose it, Morflo shows the filled picture and lets you change the colour. Save,
then reveal the result in its folder. Numeric suffixing
protects an existing output with the same name.

JPEG is useful for photographs and broad compatibility. PNG can be more
appropriate for transparent graphics, sharp text and screenshots.

## WebP to PNG

Add the WebP, choose **Change…** and then **PNG**. A transparent WebP also offers **Keep
transparency**. Neither reading nor writing WebP needs an external media engine. Conversion cannot restore detail already lost in the
source, and the PNG can be larger.

An animated WebP requires explicit first-frame consent before still-image
conversion. Morflo does not silently flatten an animation into one image.

## Create an ICO

Choose **ICO** under **Change…** to write one icon containing 16, 32, 48 and 256 px entries. Morflo
fits and pads the image without stretching. This converts an existing image;
it does not design a logo or promise an operating-system association.

## Troubleshooting

For same-format recompression or a maximum number of KB/MB per output, see
[output size limits](output-size-limit.md).

**Part of this picture is missing** means the file stops before its picture does,
usually because a download or a copy was interrupted. Look for a complete copy. If
there is none, **Use what is left** converts the part that is there; until then the
picture is left out of Save and of every "wash all". Morflo finds this from the way
the file is built. It does not find damage inside a file of the right length, for
example a WebP, AVIF, BMP or TIFF whose missing part was filled with zeros, so look at
the preview of a file you do not trust.

An unavailable output has a capability reason. A damaged source should produce
an actionable error rather than a partially published file. Metadata Preserve
requires an external media engine and remains best-effort across formats.
For private reporting guidance, see [Security](../../SECURITY.md).
