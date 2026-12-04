// SPDX-FileCopyrightText: 2026 Marcus Baw
// SPDX-License-Identifier: MIT

// Builds a configurable valid fixture, the frozen demo and a Wales fixture.
// TEST_PRACTICE_DIR can exercise any valid practice independently of this
// repository's intentionally unapproved real-practice demo. Tests that
// use "site" must pass for any valid practice, because practices run them on
// their own copy before publishing. These tests protect the clinical safety controls described
// in docs/clinical-safety/hazard-log.md.

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Eleventy from "@11ty/eleventy";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "practice-build-"));

async function build(practiceDir, name) {
  const output = path.join(tmp, name);
  process.env.PRACTICE_DIR = practiceDir;
  const elev = new Eleventy("src", output, {
    configPath: "eleventy.config.js",
    quietMode: true,
  });
  await elev.write();
  delete process.env.PRACTICE_DIR;
  return output;
}

function htmlFiles(dir) {
  return fs
    .readdirSync(dir, { recursive: true })
    .filter((f) => f.endsWith(".html"))
    .map((f) => path.join(dir, f));
}

const read = (dir, file) => fs.readFileSync(path.join(dir, file), "utf8");

let site;
let demo;
let wales;

before(async () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    site = await build(process.env.TEST_PRACTICE_DIR ?? "tests/fixtures/demo-practice", "site");
    demo = await build("tests/fixtures/demo-practice", "demo");
    wales = await build("tests/fixtures/wales-practice", "wales");
  } finally {
    console.warn = warn;
  }
});

after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test("shared urgent help appears only on home and appointments (hazard H1)", () => {
  for (const dir of [site, demo, wales]) {
    const files = htmlFiles(dir);
    assert.ok(files.length > 10);
    for (const file of files) {
      const html = fs.readFileSync(file, "utf8");
      const route = path.relative(dir, file).replaceAll(path.sep, "/");
      const shouldShowSharedHelp = ["index.html", "appointments/index.html"].includes(route);
      if (shouldShowSharedHelp) {
        assert.match(html, /data-safety="urgent-help"/, `${route} is missing shared urgent help`);
        assert.match(html, /href="tel:999"/, `${route} is missing 999`);
        assert.match(html, /href="tel:111"/, `${route} is missing 111`);
      } else {
        assert.doesNotMatch(
          html,
          /data-safety="urgent-help"/,
          `${route} unexpectedly shows shared urgent help`,
        );
      }
    }
    assert.match(
      read(dir, "appointments/index.html"),
      /Call 999 or go to A&amp;E now/,
      "appointments must retain its emergency care card",
    );
  }
});

test("urgent help links to the right 111 service for the nation", () => {
  assert.match(read(demo, "index.html"), /https:\/\/111\.nhs\.uk\//);
  assert.match(read(wales, "index.html"), /https:\/\/111\.wales\.nhs\.uk\//);
  assert.doesNotMatch(read(wales, "index.html"), /https:\/\/111\.nhs\.uk\//);
});

test("all standard pages are built", () => {
  for (const page of [
    "index.html",
    "appointments/index.html",
    "prescriptions/index.html",
    "test-results/index.html",
    "opening-times/index.html",
    "contact/index.html",
    "register/index.html",
    "our-team/index.html",
    "services/index.html",
    "news/index.html",
    "about/index.html",
    "urgent-help/index.html",
    "complaints/index.html",
    "accessibility-statement/index.html",
    "cookies/index.html",
    "privacy-notice/index.html",
    "404.html",
  ]) {
    assert.ok(fs.existsSync(path.join(site, page)), `${page} was not built`);
  }
});

test("practice Markdown routes replace matching wrappers and keep the home safety panel", async () => {
  const practiceDir = path.join(tmp, "practice-with-route-overrides");
  fs.cpSync("tests/fixtures/demo-practice", practiceDir, { recursive: true });
  fs.writeFileSync(
    path.join(practiceDir, "pages", "index.md"),
    "---\ntitle: Fixture home\n---\nFixture home markdown replaces the generic home template.\n",
  );
  fs.writeFileSync(
    path.join(practiceDir, "pages", "about.md"),
    "---\ntitle: Fixture about\n---\nFixture about markdown replaces the generic about wrapper.\n",
  );

  const output = await build(practiceDir, "practice-route-overrides");
  assert.match(
    read(output, "index.html"),
    /Fixture home markdown replaces the generic home template/,
  );
  assert.match(read(output, "index.html"), /data-safety="urgent-help"/);
  assert.ok(!fs.existsSync(path.join(output, "index", "index.html")));
  assert.match(
    read(output, "about/index.html"),
    /Fixture about markdown replaces the generic about wrapper/,
  );
  assert.doesNotMatch(read(output, "about/index.html"), /data-safety="urgent-help"/);
  assert.match(read(output, "prescriptions/index.html"), /Order a repeat prescription/);
});

test("only explicitly marked practice news articles use nested news routes", async () => {
  const practiceDir = path.join(tmp, "news-route-opt-in");
  fs.cpSync("tests/fixtures/demo-practice", practiceDir, { recursive: true });
  fs.writeFileSync(
    path.join(practiceDir, "pages", "news-ordinary-page.md"),
    "---\ntitle: Ordinary practice page\n---\n\nPage content.\n",
  );
  fs.writeFileSync(
    path.join(practiceDir, "pages", "news-marked-article.md"),
    "---\ntitle: Marked news article\nnews_article: true\n---\n\nArticle content.\n",
  );

  const output = await build(practiceDir, "news-route-opt-in-output");
  assert.ok(fs.existsSync(path.join(output, "news-ordinary-page", "index.html")));
  assert.equal(fs.existsSync(path.join(output, "news", "ordinary-page", "index.html")), false);
  assert.ok(fs.existsSync(path.join(output, "news", "marked-article", "index.html")));
  assert.equal(fs.existsSync(path.join(output, "news-marked-article", "index.html")), false);
});

test("the practice blog generates previews and filters only approved topics", async () => {
  const practiceDir = path.join(tmp, "practice-with-blog");
  fs.cpSync("tests/fixtures/demo-practice", practiceDir, { recursive: true });
  const pages = path.join(practiceDir, "pages");
  fs.writeFileSync(
    path.join(pages, "news.md"),
    "---\ntitle: Practice blog\nlayout: blog.njk\n---\n\n## Earlier reports\n\nFictional archived report.\n",
  );
  fs.writeFileSync(
    path.join(pages, "index.md"),
    "---\ntitle: Fixture home\n---\n\nFictional practice homepage.\n",
  );
  fs.writeFileSync(
    path.join(pages, "news-sleep-feature.md"),
    "---\ntitle: Sleep feature\ncard_title: A post about sleep\ndescription: A short preview about sleep.\nsubtitle: A sleep study\nbyline: The practice team\ndate: 2026-12-02\nimage: { src: /images/blog/card.webp, alt: A bedroom }\ntopics: [Sleep, Unapproved topic]\nnews_article: true\n---\n\nFull post about sleep.\n",
  );
  fs.writeFileSync(
    path.join(pages, "news-practice-update.md"),
    "---\ntitle: Fictional practice update\narticle_image: { src: /images/blog/article.webp, alt: A practice sign }\ndate: 2026-12-01\ntopics: [Practice updates]\nnews_article: true\n---\n\nFull practice update.\n",
  );
  for (const [slug, date] of [
    ["practice-update-newest", "2026-12-03"],
    ["practice-update-middle", "2026-11-30"],
    ["practice-update-oldest", "2026-11-29"],
  ]) {
    fs.writeFileSync(
      path.join(pages, `news-${slug}.md`),
      `---\ntitle: ${slug}\ndate: ${date}\ntopics: [Practice updates]\nnews_article: true\n---\n\nFull ${slug}.\n`,
    );
  }

  const output = await build(practiceDir, "practice-blog-output");
  const blogIndex = read(output, "news/index.html");
  assert.match(blogIndex, /href="\/news\/sleep-feature\/"[^>]*>\s*A post about sleep/);
  assert.match(blogIndex, /A short preview about sleep\./);
  assert.match(
    blogIndex,
    /A short preview about sleep\.[\s\S]*?By The practice team[\s\S]*?<strong class="nhsuk-tag nhsuk-tag--blue">Sleep<\/strong>/,
  );
  assert.doesNotMatch(blogIndex, /Full post about sleep\./);
  const home = read(output, "index.html");
  assert.match(home, /<h2 id="practice-blog-heading">Practice blog<\/h2>/);
  assert.match(home, /A post about sleep/);
  assert.match(home, /Fictional practice update/);
  assert.doesNotMatch(home, /practice-updates-heading/);
  fs.writeFileSync(
    path.join(pages, "index.md"),
    "---\ntitle: Fixture home\nhideLatestBlog: true\n---\n\nFictional practice homepage with blog cards hidden.\n",
  );
  const hiddenOutput = await build(practiceDir, "practice-blog-hidden-home-output");
  const hiddenHome = read(hiddenOutput, "index.html");
  assert.doesNotMatch(hiddenHome, /practice-blog-heading/);
  assert.doesNotMatch(hiddenHome, /A post about sleep/);
  assert.doesNotMatch(hiddenHome, /Fictional practice update/);
  assert.match(hiddenHome, /data-safety="urgent-help"/);
  const blog = read(output, "news/index.html");
  assert.match(blog, /Fictional archived report\./);
  assert.match(blog, /href="\/news\/" aria-current="page">All<\/a>/);
  assert.match(blog, /href="\/news\/topics\/sleep\/">Sleep<\/a>/);
  assert.match(blog, /href="\/news\/topics\/practice-updates\/"/);
  assert.match(blog, /src="\/images\/blog\/card.webp" alt="A bedroom"/);
  assert.doesNotMatch(blog, /src="\/images\/blog\/article.webp"/);
  assert.doesNotMatch(blog, /Unapproved topic/);
  assert.ok(!fs.existsSync(path.join(output, "news/topics/unapproved-topic/index.html")));
  assert.ok(!fs.existsSync(path.join(output, "news/topics/food/index.html")));

  const sleep = read(output, "news/topics/sleep/index.html");
  assert.match(sleep, /href="\/news\/topics\/sleep\/" aria-current="page">Sleep<\/a>/);
  assert.match(sleep, /href="\/news\/sleep-feature\/"/);
  assert.doesNotMatch(sleep, /href="\/news\/practice-update\/"/);
  const sleepArticle = read(output, "news/sleep-feature/index.html");
  assert.match(
    sleepArticle,
    /A sleep study<\/p>\s*<p[^>]*>\s*By The practice team\s*<span aria-hidden="true"> · <\/span>\s*<time datetime="2026-12-02">2 December 2026<\/time>\s*<\/p>\s*<ul[^>]*aria-label="Topics">\s*<li>\s*<strong class="nhsuk-tag nhsuk-tag--blue">Sleep<\/strong>\s*<\/li>\s*<\/ul>\s*<p>Full post about sleep\./,
  );
  assert.doesNotMatch(sleepArticle, /src="\/images\/blog\/card.webp"/);
  assert.doesNotMatch(sleepArticle, /Unapproved topic/);
  const updateArticle = read(output, "news/practice-update/index.html");
  assert.doesNotMatch(updateArticle, /src="\/images\/blog\/article.webp"/);
  assert.match(updateArticle, /<p>Full practice update\./);
});

test("NHS.UK frontend assets are copied", () => {
  for (const asset of [
    "assets/nhsuk-frontend.min.css",
    "assets/nhsuk-frontend.min.js",
    "assets/init.js",
    "assets/practice.css",
    "assets/images/favicon.svg",
  ]) {
    assert.ok(fs.existsSync(path.join(site, asset)), `${asset} is missing`);
  }
});

test("NHS.UK frontend macros render as HTML, not escaped text", () => {
  const html = read(site, "index.html");
  assert.match(html, /<header class="nhsuk-header/);
  assert.doesNotMatch(html, /&lt;div class=/);
});

test("the demo site is labelled and hidden from search engines", () => {
  const html = read(demo, "index.html");
  assert.match(html, /demonstration website for a fictional GP practice/);
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.doesNotMatch(read(wales, "index.html"), /fictional GP practice/);
});

test("the online consultation link and phone number are on the appointments page", () => {
  const html = read(demo, "appointments/index.html");
  assert.match(html, /href="https:\/\/example\.com\/fernmoor-online-consultation"/);
  assert.match(html, /href="tel:\+441632960000"/);
});

test("embed code is included as given", () => {
  assert.match(
    read(wales, "appointments/index.html"),
    /<script src="https:\/\/widget\.klinik\.co\.uk\/embed\.js"><\/script>/,
  );
});

test("England sites show CQC and GP earnings; Wales sites show HIW instead", () => {
  const england = read(demo, "about/index.html");
  assert.match(england, /cqc\.org\.uk\/location\/1-000000000/);
  assert.match(england, /£82,000 before tax and National Insurance/);
  const welsh = read(wales, "about/index.html");
  assert.match(welsh, /Healthcare Inspectorate Wales/);
  assert.doesNotMatch(welsh, /GP earnings/);
});

test("opening times are written in NHS style", () => {
  const html = read(demo, "opening-times/index.html");
  assert.match(html, /8am to 6:30pm/);
  assert.match(html, /7:30am to 6:30pm/);
  assert.match(html, /Saturday<\/th>\s*<td class="nhsuk-table__cell">\s*Closed/);
});

test("extra Markdown pages are built and linked from the services page", () => {
  assert.match(read(demo, "fit-notes/index.html"), /<h1>Fit notes<\/h1>/);
  assert.match(read(demo, "services/index.html"), /href="\/fit-notes\/">Fit notes</);
});

test("the accessibility statement names the practice and contact details", () => {
  const html = read(demo, "accessibility-statement/index.html");
  assert.match(html, /applies to the Fernmoor Medical Practice website/);
  assert.match(html, /01632\u00a0960000/);
});

test("Wales complaints point to Putting Things Right and the Welsh ombudsman", () => {
  const html = read(wales, "complaints/index.html");
  assert.match(html, /Putting Things Right/);
  assert.match(html, /ombudsman\.wales/);
});

test("the appointments page warns against using the form in an emergency (hazard H5)", () => {
  const html = read(demo, "appointments/index.html");
  assert.match(html, /nhsuk-card--care--emergency/);
  assert.match(html, /Do not use our online form/);
});
