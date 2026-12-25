# Get started with Morflo

Morflo converts images on your computer without uploading them. Common image
conversion works with the built-in engine; no FFmpeg installation is needed.

## Install

1. [Download the installer](https://github.com/snowyukitty/morflo/releases/latest) for
   Windows 11, 64-bit, and open it. It installs for your account only.
2. The file is not signed. Windows may warn, and a PC with Smart App Control turned on
   will not open it. To check the file first, run
   `Get-FileHash .\Morflo_0.4.0_x64-setup.exe` in PowerShell and compare the result with
   the SHA-256 on the release page.

To remove Morflo, use **Settings → Apps → Installed apps** in Windows. Your pictures
stay where they are.

## Add FFmpeg for videos

Videos, animated GIFs and AVIF need FFmpeg, a free program that does not come with
Morflo. Open **Terminal** from the Start menu, run `winget install Gyan.FFmpeg`, and
then choose **Check again** in Morflo's engine diagnostics. JPEG, PNG, WebP and ICO
work without it. With FFmpeg, JPEG and PNG files are made by FFmpeg too, and their sizes
differ a little from those of the built-in engine.

## Your first conversion

1. Open Morflo and choose **Choose files**, or drop images into the window.
2. The file hangs on the line. Choose a way below it: **Easy to share**,
   **Keep full size**, **Keep transparency** when the picture is see-through, or
   **Under … MB**. Each shows its measured size.
3. Slide the red peg to compare the original with the result. Choose **Up close** for
   fine detail or **Check the lint** to see where it changed most. This is a real
   conversion that has not been saved. Choose **Change…** for format, quality,
   dimensions or metadata.
4. Choose **Save**, then **Reveal in folder**.

The default destination is beside the source. If that output name exists,
Morflo adds a number. The original file stays unchanged.

To enforce a maximum number of KB or MB, choose **Change…** and enable
**Limit output file size**. The limit applies to each compatible selected file, including
same-format recompression. Quality may decrease, and an impossible target
fails without saving an oversized file. See [output size limits](output-size-limit.md).

After saving, the name of the new file and its measured size stay beside the
picture. A result can be heavier than its original; Morflo says so before you save.
**Settings** holds the language and what happens when a file already exists.

## More than one image

Choose several files and open **See all**. Select their checkboxes or **Select
all**, then choose a way. On the line, **Wash all … pictures this way** does the same. Each compatible image gets its own settings. For example,
**Keep full size** uses JPEG for an opaque photo and keeps alpha in a transparent
image. Video settings stay unchanged. **Save** converts all ready files
in the queue, including ready files outside the current selection.

Use **Needs attention** to find failed or canceled files and **Saved** to
review successful outputs. **Prepare N retries** keeps existing conversion
settings and returns recoverable files to review without starting conversion.
Filters do not change the queue-wide scope of Save or measured totals.
See [recover an interrupted batch](batch-recovery.md).

## Understand availability

With the built-in engine, PNG, JPEG, WebP and ICO output are ready. AVIF output, video conversion and animated
GIF creation need a compatible local media engine. Unavailable formats are
marked with a reason; Engine Diagnostics explains the active engine.

If an added video needs FFmpeg, choose **How to add FFmpeg** beside it. After making an engine available, choose **Try again**. The
original remains in the queue and images can still use the built-in engine.

Do not install an executable from an untrusted source. Morflo's engine
selection checks compatibility, not the safety of an arbitrary downloaded file.

## Common questions

**Will my image become smaller?** The result depends on the source and chosen
format. Morflo measures the actual output. PNG may grow; JPEG compression loses
some detail. See [compress images offline](compress-images-offline.md).

**What happens to transparent areas?** They are kept unless you choose otherwise.
JPEG cannot be see-through, so it fills them with a colour you can change. Morflo
shows the filled picture before you save.

**Why does File Explorer show another size?** Morflo counts 1 KB as 1,000 bytes, like
the size limit. File Explorer counts 1,024, so its numbers are a little smaller. The
file is the same.

**What happens to metadata?** The default image policy is Remove. The built-in
engine cannot honor Preserve; that explicit request is refused. Outcomes retain
your metadata choice. Color-profile preservation across formats is best-effort,
not a guarantee of identical color.

**What happens to an animated input?** Still-image conversion requires an
explicit **Use the first frame** choice. Outcomes do not make that choice.

**What if a video was cut short?** Morflo says **This video ends early** before you
save, and converts the part that is there. An MP4 whose index comes last cannot be
opened at all once its end is missing. An MPEG transport stream states no length, so
it only shows the shorter duration.

**Can I report a problem without sending my file?** Yes. Describe the format,
version and steps in the [bug form](https://github.com/snowyukitty/morflo/issues/new?template=bug_report.yml).
Remove private paths from diagnostics and screenshots. A synthetic example is
preferable to personal media.
