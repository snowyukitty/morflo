import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, describe, expect, test } from "vitest";

import { App } from "./App";
import { copy } from "./i18n";

function setView(query: string): void {
  window.history.replaceState({}, "", `/?${query}`);
}

/** Every setting is on the label. It is opened from the line or for a selection. */
async function openLabel(user: UserEvent, name = "Change…"): Promise<HTMLElement> {
  await user.click(screen.getByRole("button", { name }));
  return screen.getByRole("dialog", { name: "Your own way" });
}

const takeOut = async (user: UserEvent) => {
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("dialog")).toBeNull();
};

const hang = (user: UserEvent, name: string) =>
  user.click(screen.getByRole("button", { name: `Inspect ${name}` }));

afterEach(() => {
  cleanup();
  window.history.replaceState({}, "", "/");
  window.localStorage.clear();
});

describe("Morflo primary UI", () => {
  test("uses explicit calm labels for every engine trust source", () => {
    expect(copy.diagnostics.sourceLabels).toEqual({
      bundled: "Reviewed bundled engine",
      project: "Development engine",
      selected: "Session engine",
      system: "System engine",
      native: "Built-in image engine",
      missing: "Unavailable",
    });
  });

  test("shows the privacy promise and a single clear empty-state action", () => {
    setView("demo=empty&theme=light");
    render(<App />);

    expect(screen.getByRole("heading", { name: "Hang a picture here" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /choose files/i })).toBeVisible();
    expect(screen.getByText(/Nothing leaves this computer/)).toBeVisible();
  });

  test("makes transparency loss explicit and responds to a safe format change", async () => {
    const user = userEvent.setup();
    setView("demo=queue&theme=light");
    render(<App />);

    expect(screen.getByRole("radio", { name: /^Keep transparency/ })).toBeChecked();
    expect(screen.queryByText(/JPEG can’t be see-through/)).toBeNull();
    const share = screen.getByRole("radio", { name: /^Easy to share/ });
    expect(share).toHaveAccessibleName(/JPEG, not see-through/);
    await user.click(share);
    await waitFor(() => expect(screen.getByText(/JPEG can’t be see-through/)).toBeVisible());
    await openLabel(user);
    expect(screen.getByText("JPEG has no transparency", { selector: "strong" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "PNG. Keeps transparency" }));
    expect(screen.queryByText("JPEG has no transparency", { selector: "strong" })).toBeNull();
    await takeOut(user);
    expect(screen.queryByText(/JPEG can’t be see-through/)).toBeNull();
  });

  test("supports queue removal and conversion from the keyboard", async () => {
    const user = userEvent.setup();
    setView("demo=queue&screen=all&theme=light");
    render(<App />);

    await user.click(screen.getByRole("checkbox", { name: "Select 夏祭り poster.png" }));
    const checkbox = screen.getByRole("checkbox", { name: "Select O'Reilly jumper.jpg" });
    await user.click(checkbox);
    checkbox.blur();
    await user.keyboard("{Delete}");
    expect(screen.queryByText("O'Reilly jumper.jpg")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);

    await user.keyboard("{Control>}{Enter}{/Control}");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^Cancel all/ })).toBeVisible(),
    );
  });

  test("recommends a usable output without an external engine", async () => {
    const user = userEvent.setup();
    setView("demo=engine-native&theme=light");
    render(<App />);
    await hang(user, "O'Reilly jumper.jpg");
    await openLabel(user);
    expect(screen.getByRole("button", { name: "WebP. Smaller web image" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /^AVIF/ })).toBeDisabled();
    await takeOut(user);
    await user.click(screen.getByRole("radio", { name: /^Keep full size/ }));
    expect(screen.queryByRole("radio", { name: /^Keep transparency/ })).toBeNull();
    await openLabel(user);
    expect(screen.getByRole("button", { name: "Smaller" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByLabelText("Resize mode")).toHaveValue("original");
  });

  test("shows the measured result before anything is saved", async () => {
    const user = userEvent.setup();
    setView("demo=queue&theme=light");
    render(<App />);
    const result = await screen.findByRole("region", { name: "Result" });
    await waitFor(() => expect(result).toHaveTextContent("32% heavier"));
    const share = screen.getByRole("radio", { name: /^Easy to share/ });
    await waitFor(() => expect(share).toHaveAccessibleName(/408 KB/));
    await user.click(share);
    expect(share).toBeChecked();
    expect(result).toHaveTextContent("408 KB");
    expect(result).toHaveTextContent("1440 × 1920");
    await user.click(screen.getByRole("radio", { name: /^Keep transparency/ }));
    await waitFor(() => expect(result).toHaveTextContent("PNG keeps every thread"));
  });

  test("never shows a size, a saving or a full basket before it is known", () => {
    setView("demo=queue&theme=light");
    render(<App />);
    // Nothing has been measured on the first render.
    expect(screen.getByRole("region", { name: "Result" })).toHaveTextContent("Weighing…");
    for (const way of screen.getAllByRole("radio")) {
      expect(way).not.toHaveAccessibleName(/\d ?[KM]B, (?:Lightest|JPEG|PNG|WebP)/);
    }
    expect(screen.queryByText("Lightest")).toBeNull();
    expect(screen.getByRole("button", { name: "Save 3 files" })).toBeVisible();
    expect(document.querySelector(".basket image")).toBeNull();
  });

  test("keeps your own way while you try the others", async () => {
    const user = userEvent.setup();
    setView("demo=queue&theme=light");
    render(<App />);
    await hang(user, "O'Reilly jumper.jpg");
    expect(screen.getByRole("radio", { name: /^Just convert it/ })).toBeChecked();
    await openLabel(user);
    await user.click(screen.getByRole("button", { name: "Best quality" }));
    await takeOut(user);
    expect(screen.getByRole("radio", { name: /^Your own way/ })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /^Under 1 MB/ }));
    await user.click(screen.getByRole("radio", { name: /^Your own way/ }));
    await openLabel(user);
    expect(screen.getByRole("button", { name: "Best quality" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("checkbox", { name: "Limit output file size" })).not.toBeChecked();
  });

  test("chooses a way with the arrow keys", async () => {
    const user = userEvent.setup();
    setView("demo=queue&theme=light");
    render(<App />);
    screen.getByRole("radio", { name: /^Keep transparency/ }).focus();
    await user.keyboard("{ArrowRight}");
    const limit = screen.getByRole("radio", { name: /^Under 1 MB/ });
    expect(limit).toBeChecked();
    expect(limit).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(limit).not.toBeChecked();
  });

  test("says why a video has no result to show yet", async () => {
    const user = userEvent.setup();
    setView("demo=queue&theme=light");
    render(<App />);
    await hang(user, "京都散歩 🧳.mov");
    const result = screen.getByRole("region", { name: "Result" });
    expect(result).toHaveTextContent("Weighed when it is saved");
    expect(screen.queryByRole("slider", { name: "Compare original and result" })).toBeNull();
  });

  test("applies sharing to each selected image without changing video settings", async () => {
    const user = userEvent.setup();
    setView("demo=queue&screen=all&theme=light");
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Select all" }));
    await user.click(screen.getByRole("button", { name: "Easy to share" }));
    for (const name of ["夏祭り poster.png", "O'Reilly jumper.jpg"]) {
      await hang(user, name);
      expect(screen.getByRole("radio", { name: /^Easy to share/ })).toBeChecked();
      await openLabel(user);
      expect(screen.getByLabelText("Resize mode")).toHaveValue("contain");
      expect(screen.getByLabelText(/^Width/)).toHaveValue(1920);
      expect(screen.getByLabelText(/^Height/)).toHaveValue(1920);
      await takeOut(user);
    }
    await hang(user, "京都散歩 🧳.mov");
    expect(screen.getByRole("button", { name: /^MP4/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("keeps alpha when making a smaller image with the built-in engine", async () => {
    const user = userEvent.setup();
    setView("demo=engine-native&theme=dark");
    render(<App />);
    await user.click(screen.getByRole("radio", { name: /^Keep full size/ }));
    await openLabel(user);
    expect(screen.getByRole("button", { name: "WebP. Smaller web image" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByText("JPEG has no transparency", { selector: "strong" })).toBeNull();
    expect(screen.getByLabelText("Resize mode")).toHaveValue("original");
  });

  test("has no serious automated accessibility violations in the working state", async () => {
    setView("demo=queue&theme=light");
    const { container } = render(<App />);
    const result = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
      },
    });

    expect(result.violations.filter((violation) => violation.impact === "serious")).toEqual([]);
  });

  test("cancels one active job without affecting the queued item", async () => {
    const user = userEvent.setup();
    setView("demo=active&screen=all&theme=light");
    render(<App />);

    await user.click(screen.getByRole("button", { name: "Cancel Tokyo morning.mov" }));
    expect(screen.getByText("Canceled")).toBeVisible();
    expect(screen.getByText("cover.jpg")).toBeVisible();
    expect(screen.getByText("Waiting")).toBeVisible();
  });

  test("offers a focused GIF range, tuned presets, and local preview action", async () => {
    const user = userEvent.setup();
    setView("demo=gif&theme=light");
    render(<App />);

    expect(screen.getByText("6.0 sec selected")).toBeVisible();
    expect(screen.getByText("0:00.0")).toBeVisible();
    expect(screen.getByText("0:06.0")).toBeVisible();
    expect(screen.getByRole("heading", { name: "launch-loop.mp4" })).toBeVisible();
    const start = screen.getByRole("slider", { name: "GIF start time" });
    const end = screen.getByRole("slider", { name: "GIF end time" });
    expect(start).toHaveAttribute("max", "5.5");
    expect(start).toHaveAttribute("aria-valuetext", "0:00.0 into the source video");
    expect(end).toHaveAttribute("min", "0.5");
    fireEvent.change(start, { target: { value: "2" } });
    expect(end).toHaveAttribute("min", "2.5");
    expect(screen.getByText("4.0 sec selected")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "High quality" }));
    await openLabel(user);
    expect(screen.getByLabelText("Width")).toHaveValue(720);
    expect(screen.getByLabelText("Frames/sec")).toHaveValue(18);
    await takeOut(user);

    await user.click(screen.getByRole("button", { name: "Play" }));
    expect(
      screen.getByText("Video preview is available in the Morflo desktop app"),
    ).toBeInTheDocument();
  });

  test("has no serious automated accessibility violations in the GIF workbench", async () => {
    setView("demo=gif&theme=dark");
    const { container } = render(<App />);
    const result = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
      },
    });

    expect(result.violations.filter((violation) => violation.impact === "serious")).toEqual([]);
  });

  test("keeps failed inspection out of conversion until retry succeeds", async () => {
    const user = userEvent.setup();
    setView("demo=error&theme=light");
    render(<App />);

    expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  });

  test("restores settings focus and persists the versioned collision preference", async () => {
    const user = userEvent.setup();
    setView("demo=queue&theme=light");
    const first = render(<App />);

    await user.keyboard("{Control>},{/Control}");
    const close = screen.getByRole("button", { name: "Close settings" });
    expect(close).toHaveFocus();
    await user.selectOptions(screen.getByLabelText("Default collision behavior"), "skip");
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Settings" })).toHaveFocus();

    first.unmount();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByLabelText("Default collision behavior")).toHaveValue("skip");
  });

  test("changes the language of everything on screen, but never a file name", async () => {
    const user = userEvent.setup();
    setView("demo=queue&theme=light");
    const first = render(<App />);
    await user.click(screen.getByRole("button", { name: "Settings" }));
    await user.selectOptions(screen.getByLabelText("Language"), "ja");
    expect(document.documentElement).toHaveAttribute("lang", "ja");
    expect(screen.getByRole("region", { name: "物干しロープ" })).toBeVisible();
    expect(screen.getAllByText("夏祭り poster.png").length).toBeGreaterThan(0);

    first.unmount();
    render(<App />);
    expect(screen.getByRole("button", { name: "設定" })).toBeVisible();
  });

  test("an error already on screen follows the chosen language", async () => {
    const user = userEvent.setup();
    setView("demo=error&theme=light");
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Settings" }));
    await user.selectOptions(screen.getByLabelText("Language"), "zh-Hant");
    expect(screen.getByRole("alert")).toHaveTextContent("這個檔案似乎損壞了");
  });

  test("requires an explicit per-conversion choice before replacing an output", async () => {
    const user = userEvent.setup();
    setView("demo=queue&theme=light");
    render(<App />);

    await openLabel(user);
    await user.selectOptions(screen.getByLabelText("If a file exists"), "replace");
    expect(
      screen.getByText("This conversion may replace an existing output.", { exact: false }),
    ).toBeVisible();
  });

  test("turns a missing engine into a focused, actionable diagnostic flow", async () => {
    const user = userEvent.setup();
    setView("demo=engine-missing&theme=light");
    const { container } = render(<App />);

    const trigger = screen.getByRole("button", { name: "Open Diagnostics for details" });
    await user.click(trigger);

    expect(screen.getByRole("dialog", { name: "Local media engine" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Local media engine" })).toBeVisible();
    expect(screen.getByText("Engine needed")).toBeVisible();
    expect(screen.getAllByText("Unavailable")).toHaveLength(9);
    expect(screen.getByRole("button", { name: "Close engine diagnostics" })).toHaveFocus();

    const result = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
      },
    });
    expect(result.violations.filter((violation) => violation.impact === "serious")).toEqual([]);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Local media engine" })).toBeNull();
    expect(trigger).toHaveFocus();
  });

  test("shows capability evidence for a ready engine", () => {
    setView("demo=queue&panel=diagnostics&theme=dark");
    render(<App />);

    expect(screen.getByText("Ready to convert")).toBeVisible();
    expect(screen.getByText("8 / 8")).toBeVisible();
    expect(screen.getAllByText("Available")).toHaveLength(8);
    expect(screen.getAllByText("System engine").length).toBeGreaterThan(0);
  });

  test("turns a completed file into a truthful conversion receipt", () => {
    setView("demo=complete&theme=light");
    render(<App />);

    const saved = screen.getByRole("region", { name: "Saved" });
    expect(saved).toHaveTextContent("72 MB");
    expect(saved).toHaveTextContent("61% lighter");
    expect(saved).toHaveTextContent("MP4 · 1080 × 1920 · 0:42");
    expect(saved).toHaveTextContent("京都散歩 🧳.mp4");
    expect(within(saved).getByTitle("Same folder as source")).toBeVisible();
    expect(screen.getByText("The original is never washed.")).toBeVisible();
    expect(screen.getByText("2 saved. Originals untouched.")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Reveal output for 京都散歩 🧳.mov" }),
    ).toBeEnabled();
  });

  test("summarizes a selected completed batch without hiding partial failure", async () => {
    const user = userEvent.setup();
    setView("demo=partial&screen=all&theme=light");
    render(<App />);

    expect(document.querySelector(".ledger-total")).toHaveTextContent("1 of 2 saved");
    await user.click(screen.getByRole("button", { name: "Needs attention 1" }));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("button", { name: /^Retry / })).toBeVisible();
  });

  test("keeps the completed outcome accessible in dark mode", async () => {
    setView("demo=complete&theme=dark");
    const { container } = render(<App />);
    const result = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false },
      },
    });

    expect(result.violations.filter((violation) => violation.impact === "serious")).toEqual([]);
  });
});

describe("transparency", () => {
  const row = (name: string) =>
    screen.getAllByRole("listitem").find((item) => item.textContent.includes(name));

  test("keeps it by default, and only where there is some", () => {
    setView("demo=transparency&screen=all&theme=light");
    render(<App />);
    expect(row("goldfish sticker.png")).toHaveTextContent("PNG");
    expect(row("西瓜 screenshot.png")).toHaveTextContent("JPEG");
    expect(row("O'Reilly jumper.jpg")).toHaveTextContent("WebP");
    expect(document.body).not.toHaveTextContent("see-through");
  });

  test("offers nothing to keep for an alpha channel that is opaque", async () => {
    const user = userEvent.setup();
    setView("demo=transparency&theme=light");
    render(<App />);
    await hang(user, "西瓜 screenshot.png");
    expect(screen.getByRole("radio", { name: /^Just convert it/ })).toBeChecked();
    expect(screen.queryByRole("radio", { name: /^Keep transparency/ })).toBeNull();
    await openLabel(user);
    expect(screen.queryByText("JPEG has no transparency", { selector: "strong" })).toBeNull();
  });

  test("says how many pictures a wash fills, before saving", async () => {
    const user = userEvent.setup();
    setView("demo=transparency&screen=all&theme=light");
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Easy to share" }));
    expect(screen.getByText("1 picture will no longer be see-through.")).toBeVisible();
    expect(row("goldfish sticker.png")).toHaveTextContent("JPEG, not see-through");
    expect(row("西瓜 screenshot.png")).not.toHaveTextContent("see-through");
    // The small picture shows the colour, not the squares.
    const picture = row("goldfish sticker.png")?.querySelector("img");
    expect(picture).toHaveClass("is-filled");
    expect(picture).not.toHaveClass("has-alpha");
    await user.click(screen.getByRole("button", { name: "Keep full size" }));
    expect(screen.queryByText(/no longer be see-through/)).toBeNull();
  });

  test("a picture with a missing part waits until someone chooses it", async () => {
    const user = userEvent.setup();
    setView("demo=cut&theme=light");
    render(<App />);
    expect(screen.getByText("Part of this picture is missing")).toBeVisible();
    expect(screen.getByText(/Look for a complete copy/)).toBeVisible();
    expect(screen.getByText("1 picture with a missing part is left out.")).toBeVisible();
    expect(screen.getByText("1 video ends early.")).toBeVisible();
    // Three of the four are saved, and only two pictures are washed.
    expect(screen.getByRole("button", { name: /^Save 3 files/ })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "See all 4" }));
    expect(screen.getByRole("group", { name: "Wash all 2 pictures this way" })).toBeVisible();
    expect(document.querySelectorAll(".thumb-nipped")).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Use it anyway" }));
    expect(screen.queryByText(/is left out/)).toBeNull();
    expect(screen.getByRole("button", { name: /^Save 4 files/ })).toBeEnabled();
    expect(screen.getByRole("group", { name: "Wash all 3 pictures this way" })).toBeVisible();
    // Choosing it does not hide what is wrong with it.
    expect(document.querySelectorAll(".thumb-nipped")).toHaveLength(2);
    await hang(user, "cover.jpg");
    expect(
      screen.getByRole("button", { name: "Part of this picture is missing" }),
    ).toBeVisible();
  });

  test("saving the others leaves the picture with a missing part where it is", async () => {
    const user = userEvent.setup();
    setView("demo=cut&screen=all&theme=light");
    render(<App />);
    await user.click(screen.getByRole("button", { name: /^Save 3 files/ }));
    const row = document.querySelector("[data-file-id='cut-photo']");
    expect(row).toHaveClass("status-ready");
    expect(document.querySelectorAll(".status-queued")).toHaveLength(3);
  });

  test("washing all to keep transparency leaves the others as they usually are", async () => {
    const user = userEvent.setup();
    setView("demo=transparency&theme=light");
    render(<App />);
    await user.click(screen.getByRole("radio", { name: /^Easy to share/ }));
    await user.click(screen.getByRole("button", { name: "Wash all 3 pictures this way" }));
    await user.click(screen.getByRole("radio", { name: /^Keep transparency/ }));
    await user.click(screen.getByRole("button", { name: "Wash all 3 pictures this way" }));
    for (const name of ["西瓜 screenshot.png", "O'Reilly jumper.jpg"]) {
      await hang(user, name);
      expect(screen.getByRole("radio", { name: /^Just convert it/ })).toBeChecked();
    }
    expect(screen.queryByText(/no longer be see-through/)).toBeNull();
  });
});

test("a damaged file hangs a torn cloth, not a blank one", () => {
  setView("demo=recovery&screen=all&theme=light");
  render(<App />);
  expect(document.querySelectorAll(".thumb-torn")).toHaveLength(1);
});

describe("the same way for every picture", () => {
  const limitOf = async (user: UserEvent, name: string, megabytes: string) => {
    if (!screen.queryByRole("heading", { name })) await hang(user, name);
    await user.click(screen.getByRole("radio", { name: /^Under/ }));
    const field = screen.getByLabelText("Maximum output size");
    await user.clear(field);
    await user.type(field, `${megabytes}{Enter}`);
    expect(
      screen.getByRole("radio", { name: new RegExp(`^Under ${megabytes} MB`) }),
    ).toBeChecked();
  };

  test("uses the limit on screen, not one typed for another picture", async () => {
    const user = userEvent.setup();
    setView("demo=transparency&theme=light");
    render(<App />);
    await limitOf(user, "goldfish sticker.png", "0.5");
    await limitOf(user, "西瓜 screenshot.png", "2");
    await limitOf(user, "O'Reilly jumper.jpg", "2");
    await hang(user, "goldfish sticker.png");
    // The others have a limit of their own, so this is not yet the same.
    await user.click(screen.getByRole("button", { name: "Wash all 3 pictures this way" }));
    for (const name of ["西瓜 screenshot.png", "O'Reilly jumper.jpg", "goldfish sticker.png"]) {
      await hang(user, name);
      expect(screen.getByRole("radio", { name: /^Under 0.5 MB/ })).toBeChecked();
    }
    expect(screen.queryByRole("button", { name: /^Wash all/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "See all 3" }));
    expect(screen.getByRole("button", { name: "Under 0.5 MB" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("choosing with the arrow keys takes the limit that choice shows", async () => {
    const user = userEvent.setup();
    setView("demo=transparency&theme=light");
    render(<App />);
    await limitOf(user, "goldfish sticker.png", "0.5");
    // By hand, but with its own limit.
    await openLabel(user);
    await user.click(screen.getByRole("button", { name: "Balanced" }));
    await takeOut(user);
    await limitOf(user, "O'Reilly jumper.jpg", "2");
    await hang(user, "goldfish sticker.png");
    const own = screen.getByRole("radio", { name: /^Your own way/ });
    expect(own).toBeChecked();
    expect(screen.getByRole("radio", { name: /^Under 0.5 MB/ })).not.toBeChecked();
    own.focus();
    await user.keyboard("{ArrowLeft}");
    const limit = screen.getByRole("radio", { name: /^Under/, checked: true });
    expect(limit).toHaveAccessibleName(/^Under 0.5 MB/);
    expect(limit).toHaveFocus();
  });

  test("keeps what was set by hand for a picture, to go back to", async () => {
    const user = userEvent.setup();
    setView("demo=transparency&theme=light");
    render(<App />);
    await hang(user, "O'Reilly jumper.jpg");
    await openLabel(user);
    await user.click(screen.getByRole("button", { name: "Best quality" }));
    await takeOut(user);
    await hang(user, "goldfish sticker.png");
    await user.click(screen.getByRole("radio", { name: /^Easy to share/ }));
    await user.click(screen.getByRole("button", { name: "Wash all 3 pictures this way" }));
    await hang(user, "O'Reilly jumper.jpg");
    expect(screen.getByRole("radio", { name: /^Easy to share/ })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: /^Your own way/ }));
    await openLabel(user);
    expect(screen.getByRole("button", { name: "Best quality" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

describe("output size limits", () => {
  test("keeps exact bytes when changing units and allows clearing the limit", async () => {
    const user = userEvent.setup();
    setView("demo=engine-native&theme=light");
    render(<App />);
    await hang(user, "O'Reilly jumper.jpg");
    const label = within(await openLabel(user));
    expect(label.queryByLabelText("Maximum output size")).toBeNull();
    await user.click(screen.getByRole("checkbox", { name: "Limit output file size" }));
    expect(label.getByLabelText("Maximum output size")).toHaveValue(1);
    await user.selectOptions(screen.getByLabelText("Output size unit"), "KB");
    expect(label.getByLabelText("Maximum output size")).toHaveValue(1000);
    await user.clear(label.getByLabelText("Maximum output size"));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Enter a limit between 1 KB and 100 GB.",
    );
    await user.type(label.getByLabelText("Maximum output size"), "250");
    expect(label.getByLabelText("Maximum output size")).toHaveAttribute(
      "aria-invalid",
      "false",
    );
    await user.selectOptions(screen.getByLabelText("Output size unit"), "MB");
    expect(label.getByLabelText("Maximum output size")).toHaveValue(0.25);
    await user.clear(label.getByLabelText("Maximum output size"));
    await user.type(label.getByLabelText("Maximum output size"), "0.25");
    expect(label.getByLabelText("Maximum output size")).toHaveValue(0.25);
    await takeOut(user);
    expect(screen.getByRole("radio", { name: /^Under 0.25 MB/ })).toBeInTheDocument();
    await openLabel(user);
    await user.click(screen.getByRole("checkbox", { name: "Limit output file size" }));
    expect(
      within(screen.getByRole("dialog")).queryByLabelText("Maximum output size"),
    ).toBeNull();
  });

  test("shows lossless limits and clears the video limit when choosing GIF", async () => {
    const user = userEvent.setup();
    setView("demo=queue&theme=light");
    render(<App />);
    const limit = () => screen.getByRole("checkbox", { name: "Limit output file size" });
    await openLabel(user);
    await user.click(limit());
    await user.click(screen.getByRole("button", { name: "PNG. Keeps transparency" }));
    expect(screen.getByText(/Lossless compression may not fit/)).toBeVisible();
    await takeOut(user);

    await hang(user, "京都散歩 🧳.mov");
    const label = within(await openLabel(user, "Quality, size and sound…"));
    expect(limit()).not.toBeChecked();
    await user.click(limit());
    expect(label.getByLabelText("Maximum output size")).toHaveValue(10);
    await user.click(label.getByRole("button", { name: /^GIF/ }));
    expect(screen.queryByRole("checkbox", { name: "Limit output file size" })).toBeNull();
    expect(screen.getByText(/GIF size limits are not available yet/)).toBeVisible();
    await user.click(label.getByRole("button", { name: /^MP4/ }));
    expect(limit()).not.toBeChecked();
  });
});

test("a selected image batch receives a per-file limit without changing video settings", async () => {
  const user = userEvent.setup();
  setView("demo=queue&screen=all&theme=light");
  render(<App />);
  const limit = () => screen.getByRole("checkbox", { name: "Limit output file size" });
  await user.click(screen.getByRole("button", { name: "Select all" }));
  await openLabel(user, "Change settings of 3");
  await user.click(limit());
  await takeOut(user);
  await hang(user, "京都散歩 🧳.mov");
  await openLabel(user, "Quality, size and sound…");
  expect(limit()).not.toBeChecked();
  await takeOut(user);
  await hang(user, "O'Reilly jumper.jpg");
  await openLabel(user);
  expect(limit()).toBeChecked();
});
