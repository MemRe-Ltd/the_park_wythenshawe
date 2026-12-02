// SPDX-FileCopyrightText: 2026 Marcus Baw
// SPDX-License-Identifier: MIT

// Starts the NHS.UK frontend components, such as the header menu.
import { initAll } from "./nhsuk-frontend.min.js";

initAll();

const ppgSlides = [
  "/images/homepage/ppg-paper.webp",
  "/images/homepage/ppg-cartoon.webp",
  "/images/homepage/ppg-photo.webp",
];

document.querySelectorAll("[data-ppg-rotator]").forEach((rotator) => {
  const image = rotator.querySelector("[data-ppg-image]");
  const controls = rotator.querySelector("[data-ppg-controls]");
  const pauseButton = rotator.querySelector("[data-ppg-toggle]");
  const nextButton = rotator.querySelector("[data-ppg-next]");

  if (!image || !controls || !pauseButton || !nextButton) {
    return;
  }

  ppgSlides.slice(1).forEach((slide) => {
    const preload = new Image();
    preload.src = slide;
  });

  let currentSlide = 0;
  let paused = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let pointerInside = false;
  let focusInside = false;
  let timer;

  const updateTimer = () => {
    window.clearTimeout(timer);

    if (paused || pointerInside || focusInside) {
      return;
    }

    timer = window.setTimeout(() => {
      currentSlide = (currentSlide + 1) % ppgSlides.length;
      image.src = ppgSlides[currentSlide];
      updateTimer();
    }, 9000);
  };

  const updatePauseButton = () => {
    pauseButton.setAttribute("aria-label", paused ? "Resume rotation" : "Pause rotation");
    pauseButton.dataset.paused = String(paused);
  };

  pauseButton.addEventListener("click", () => {
    paused = !paused;
    updatePauseButton();
    updateTimer();
  });

  nextButton.addEventListener("click", () => {
    currentSlide = (currentSlide + 1) % ppgSlides.length;
    image.src = ppgSlides[currentSlide];
    updateTimer();
  });

  rotator.addEventListener("pointerenter", () => {
    pointerInside = true;
    updateTimer();
  });

  rotator.addEventListener("pointerleave", () => {
    pointerInside = false;
    updateTimer();
  });

  rotator.addEventListener("focusin", () => {
    focusInside = true;
    updateTimer();
  });

  rotator.addEventListener("focusout", (event) => {
    if (!rotator.contains(event.relatedTarget)) {
      focusInside = false;
      updateTimer();
    }
  });

  updatePauseButton();
  controls.hidden = false;
  updateTimer();
});
