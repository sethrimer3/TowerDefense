import { BEDS, ONE_SHOTS, recordingUrl } from "../sound-files.ts";
import { REVIEW_GROUPS, reviewPlaybackRate } from "../sound-review.ts";
import { t } from "../i18n/index.ts";
import type { AppContext } from "./app.ts";

const groups = [
  ...Object.entries(REVIEW_GROUPS).map(([group, clips]) => ({
    title: group,
    paths: clips.map((clip) => `review/${group}/${clip}`),
  })),
  { title: "bundled", paths: [...Object.values(ONE_SHOTS).flat(), ...Object.values(BEDS)] },
];
const label = (name: string) => name.replaceAll("-", " ").replace(/^./, (first) => first.toUpperCase());

export function soundReviewHtml(approved: readonly string[]): string {
  const sections = groups.map(({ title, paths }) => {
    const rows = paths.map((path) => {
      const name = label(path.slice(path.lastIndexOf("/") + 1));
      return `<div class="setting sound-review-row"><span>${name}</span>` +
        `<button type="button" data-sound-preview="${path}" aria-label="${t("settings.soundPlay")} ${name}">${t("settings.soundPlay")}</button>` +
        `<input type="checkbox" data-sound-approve="${path}" aria-label="${t("settings.soundApprove")} ${name}"${approved.includes(path) ? " checked" : ""}></div>`;
    }).join("");
    return `<details class="sound-review-group"><summary>${label(title)}</summary>${rows}</details>`;
  }).join("");
  return `<details id="sound-review" class="sound-review"><summary>${t("settings.soundReview")}</summary>` +
    `<div class="sound-review-status" role="status"></div>${sections}</details>`;
}

let preview: HTMLAudioElement | undefined;
let playingButton: HTMLButtonElement | undefined;
const plays = new Map<string, number>();
const pitches = [0.5, 0, 1];

export function stopSoundPreview() {
  preview?.pause();
  if (preview) {
    preview.removeAttribute("src");
    preview.load();
  }
  preview = undefined;
  if (playingButton) {
    playingButton.textContent = t("settings.soundPlay");
    playingButton.setAttribute("aria-pressed", "false");
  }
  playingButton = undefined;
}

export function bindSoundReview(root: HTMLDetailsElement, ctx: AppContext) {
  const status = root.querySelector<HTMLElement>(".sound-review-status")!;
  for (const details of [root, ...Array.from(root.querySelectorAll("details"))]) {
    details.ontoggle = () => {
      if (!details.open && playingButton && details.contains(playingButton)) stopSoundPreview();
    };
  }
  root.querySelectorAll<HTMLButtonElement>("[data-sound-preview]").forEach((button) => {
    button.setAttribute("aria-pressed", "false");
    button.onclick = () => {
      const wasPlaying = playingButton === button;
      stopSoundPreview();
      status.textContent = "";
      if (wasPlaying) return;
      const path = button.dataset.soundPreview!;
      const count = plays.get(path) ?? 0;
      const audio = new Audio(recordingUrl(path));
      audio.volume = 0.45;
      audio.preservesPitch = false;
      audio.playbackRate = reviewPlaybackRate(pitches[count % pitches.length]);
      preview = audio;
      playingButton = button;
      button.textContent = t("settings.soundStop");
      button.setAttribute("aria-pressed", "true");
      const fail = () => {
        if (preview !== audio) return;
        stopSoundPreview();
        status.textContent = t("settings.soundFailed");
      };
      audio.onended = () => { if (preview === audio) stopSoundPreview(); };
      audio.onerror = fail;
      void audio.play().then(() => plays.set(path, count + 1), fail);
    };
  });
  root.querySelectorAll<HTMLInputElement>("[data-sound-approve]").forEach((input) => {
    input.onchange = () => {
      const settings = ctx.save().settings;
      const approvals = new Set(settings.approvedSounds);
      const path = input.dataset.soundApprove!;
      if (input.checked) approvals.add(path);
      else approvals.delete(path);
      settings.approvedSounds = [...approvals];
      ctx.update();
    };
  });
}
