import { expect, test, vi } from "vitest";

import { getDemoFiles } from "./demo";
import { viewSourcePicture } from "./source-pictures";

const load = vi.hoisted(() => vi.fn<(id: string) => Promise<string>>());
vi.mock("./backend", () => ({ getImageThumbnail: load, getPosterFrame: load }));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("skips rows that were scrolled past and shares what is already loaded", async () => {
  const [photo] = getDemoFiles("queue");
  if (!photo) throw new Error("demo queue is empty");
  let finish: (url: string) => void = () => undefined;
  load.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  load.mockImplementation((id) => Promise.resolve(`picture-${id}`));
  const shown = vi.fn();

  viewSourcePicture({ ...photo, id: "first" }, shown);
  const leave = viewSourcePicture({ ...photo, id: "passed" }, shown);
  viewSourcePicture({ ...photo, id: "last" }, shown);
  await settle();
  leave();
  finish("picture-first");
  await settle();

  expect(load.mock.calls.map(([id]) => id)).toEqual(["first", "last"]);
  expect(shown.mock.calls.flat()).toEqual(["picture-first", "picture-last"]);
  viewSourcePicture({ ...photo, id: "last" }, shown);
  expect(shown).toHaveBeenLastCalledWith("picture-last");
  expect(load).toHaveBeenCalledTimes(2);

  viewSourcePicture({ ...photo, id: "passed" }, shown);
  await settle();
  expect(shown).toHaveBeenLastCalledWith("picture-passed");
});
