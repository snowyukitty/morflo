# ADR 0009: Stop encoders with a Windows job object

- Status: accepted
- Date: 2026-12-25

## Context

Canceling a video started `taskkill /T` against the encoder. Starting that program
took about two seconds on the development computer and sometimes ten, while the
encoder kept running. Morflo must stop the encoder and everything it started,
nothing else, and must not remove a partial file while it is still being written.

## Decision

Each encoder is created asleep, placed in its own job object, and only then woken.
Nothing it starts can be outside the job. Canceling terminates the job, waits for the
encoder to exit, and only then removes the temporary file and reports **Canceled**.
Until then the interface says **Stopping…**.

When an encoder ends by itself, what it left in the job is ended too. Its pipes are
read for a bounded time, so a child that keeps one open can neither hold the job nor
make it deaf to **Cancel**.

If a job cannot be made or joined, the encoder is ended while it still sleeps. Nothing
is converted, and Morflo says that Windows did not let it keep control of the encoder.
An earlier version converted anyway and canceled with `taskkill`. That was slow, it could
give up, and it could not find a child whose parent had already ended. One rule that
always holds is worth more than converting on a system that forbids it. No common
Windows setup that forbids it is known: since Windows 8 a job may lie inside another.

A normal exit refuses new work, cancels what runs, waits until every unfinished file is
gone, and then ends. One task waits and leaves, so Morflo cannot live on without a
window. After ten seconds it leaves anyway: the job closes with its last handle and takes
the encoder along, which also covers a crash, and the next start removes the unfinished
file.

Morflo's own work on an unfinished file listens to **Cancel** too. Reading it for its
fingerprint stops between blocks of 64 KiB, and a check with `ffprobe` ends that program
and waits for it. So a large file on a slow disk no longer uses up the ten seconds. Two
things still can: one single read or delete that Windows does not answer, and writing the
colour profile into a finished WebP. The ten seconds and the clean-up at the next start
are therefore still needed. They are the last safety net, not the usual way.

Other systems keep their process-group signals, with a known limit: an encoder that
starts a child, sends the child's output elsewhere and then ends leaves that child
running. Morflo is neither shipped nor tested there. This must be solved first.

`windows-sys`, already a dependency, gains features. No crate was added.

## Consequences

- Another program's encoder never belongs to the job. Tests check it.
- Finding the sleeping thread uses a system snapshot of threads, a few milliseconds
  for each encoder. The standard library does not hand the thread over.
- If Morflo crashes in the instant between creating and waking an encoder, a sleeping
  process that has done nothing remains.
- While a slow exit finishes, the window is already gone, and opening Morflo again in
  that moment does nothing. This usually takes under 0.3 seconds and never more than
  about ten.
- Canceling a WebM encode took 50 to 157 ms in 40 rounds on a busy computer, where the
  earlier way took 1.9 to 9.5 seconds.
