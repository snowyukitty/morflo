# The washing line

Morflo turns one file into another, usually lighter, one. The interface shows that
as washing: files hang on a line, a file's size is its weight, and saving is the
wash. The picture is not decoration. It carries the two facts people need, which are
what the result looks like and how heavy it is.

![A photo on the line](../assets/washing-line/photo.png)

## What the picture means

- **Weight.** The line dips more under a heavier file. Sizes are always written too.
- **The peg.** The red peg divides the original from a result that was really
  converted. It is a slider and works from the keyboard.
- **Ways.** Each way to convert hangs on a second line with its own picture and its
  own measured size. The chosen one is marked by colour, a frame and its state.
- **Lint.** The ball grows with the measured difference between the two pictures.
  **Check the lint** shows where it is.
- **The basket** fills only with files that were really saved.
- **A torn cloth** is a file that cannot be read. **Linen without a picture** is a
  file that has no preview yet.
- **Checks** mean see-through, and appear only where the file is, or may be: an
  animation, or a file whose pixels could not be read, counts as see-through. When a way
  fills the clear parts, its cloth shows the fill colour instead.

## Sizes

1 KB is 1,000 bytes and 1 MB is 1,000,000, everywhere. The size limit already promised
that, and a limit and a result that count differently contradict each other on the same
screen: 1,010,000 bytes is over a 1 MB limit, yet it used to be shown as 986 KB.
File Explorer counts 1,024 and calls it KB as well, so it shows about 2% less for KB
and 5% less for MB. The other choice, counting 1,024 in the limit too, would let a file
pass here and fail at the upload form the limit was meant for, where a megabyte is
usually a million bytes.

## Words

The joke lives in a few places: the line, the lint, the note that the original is
never washed. Errors, limits, metadata and engine messages stay plain. **Save** says
what happens. Nothing is called saved, stopped or lighter before that is measured or
confirmed: a canceled file shows **Stopping…** until its encoder has exited.

A file that stops too early hangs with a corner gone, wherever it hangs, before and after
it is saved. A picture like that waits for a word, as an animation does, because the
engines paint over what is missing and report success. The mark is drawn on the cloth and
the sentence stands beside it, so neither colour nor shape has to say it alone.

## Look

- Day is a blue sky over a street, with a cream band for the choices. Night is a red
  dusk with a dark band. Both are drawn in SVG, CSS and one small WebGL cloth. If
  WebGL is missing, the picture hangs still.
- Caprasimo sets numbers and names of formats, Figtree sets text. A heading is one
  sentence in one face: Caprasimo in English, Dela Gothic One in Japanese, Noto Sans
  TC Black in Traditional Chinese. The last two contain only the characters the
  interface uses, and `scripts/build-fonts.py` rebuilds them after a change of text.
  A test fails when a character is missing.
- Japanese and Chinese lines break between phrases, not inside a word.

## Motion and cost

Cloth moves when something happened: a file arrived, a way was chosen, the peg slid.
Then it settles and the frame loop stops. With reduced motion everything hangs still.

## Fit

The window goes down to 780 × 620. The big picture gives way first, then notes; sizes,
warnings, and Save stay. Forced colours replace the drawings' colours with system
colours. Tests check overflow, clipped text and column scrollbars in all three
languages at both sizes, with text up to 200%.
