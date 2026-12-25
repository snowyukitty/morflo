# Compress and resize images offline on Windows

Use Morflo to prepare local images for sharing while preserving the original.
JPEG and PNG output work with the built-in image engine. See
[getting started](getting-started.md) for installing Morflo.

## Make a JPEG smaller

1. Add the JPEG and select it.
2. Choose **Keep full size**. Its measured size appears below it.
3. Slide the red peg and look **Up close** to judge the quality.
4. Choose **Save**.

This deliberately permits JPEG to JPEG: the goal is a useful compressed copy,
not a different extension. Re-encoding can introduce visible artifacts, and
an already compressed source may not shrink. Do not repeatedly compress the
compressed copy; start with the original when trying another setting.

## Resize a large photo for sharing

Choose **Easy to share**. Large images fit inside 1920 × 1920 px as a balanced
JPEG, maintaining aspect ratio. A 4032 × 3024 image becomes 1920 × 1440; a
640 × 420 image retains its dimensions. This outcome does not crop or enlarge.
For another size, choose **Change…** and set the dimensions.

Resizing changes the available detail. Inspect the finished image before
choosing it for printing or another task that needs the full resolution.

## Keep transparent areas

**Keep full size** uses WebP for a see-through picture. **Keep transparency** chooses PNG at the original dimensions.

PNG preserves the decoded pixels but is not a promise of smaller output,
byte-identical metadata or identical color management. To create a JPEG
instead, choose **Easy to share**. Morflo shows the filled picture and lets you change the colour.

## Process a batch

Select the pictures, choose a way, then save. Each image is evaluated
individually; an opaque photo and a transparent graphic do not receive the
same format merely because they share a selection. Inspect any failed items
separately. **Save** converts all ready files.

Outcomes retain metadata policy, animation consent, destination and collision
policy. The default naming adds a numeric suffix to existing outputs.

## Fit a maximum number of KB or MB

Choose **Under … MB**, or **Change…** and **Limit output file size** for a limit in
KB such as 500 KB. Each compatible selected image receives its
own limit. JPEG tries lower quality without changing the selected dimensions.
PNG/ICO stay lossless and may need a manual dimension change to fit.

Only measured results within the maximum are saved. An impossible limit fails
with an explanation and leaves the original untouched; a byte limit is not a
promise that every source can fit. The same control supports MP4/WebM when a
compatible local media engine is available. See [output size limits](output-size-limit.md)
for quality tradeoffs, decimal units and GIF restrictions.
