"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { parseShortcuts, webAppId } = require("../src/oldShortcut.js");

const line = (exe, args) => `    UninstallString    REG_SZ    "${exe}" ${args}\r\n`;
const CHROME = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const OURS = webAppId("https://www.npmrungame.com/");

test("sitenin kısayol kimliği tarayıcının verdiğiyle aynı", () => {
  assert.equal(OURS, "pmmicnbadploampfdagoonnjhccmgnon");
});

test("yalnızca bizim sitenin kısayolu bulunur", () => {
  const out = [
    line(CHROME, "--profile-directory=Default --uninstall-app-id=agimnkijcaahngcdmfeangaknmldooml"),
    line(CHROME, `--profile-directory="Profile 1" --uninstall-app-id=${OURS}`),
    line("C:\\x\\Uninstall npmrungame Connector.exe", "/currentuser"),
    line("C:\\x\\baska.exe", `--uninstall-app-id=${OURS}`),
  ].join("");
  assert.deepEqual(parseShortcuts(out), [{ exe: CHROME, args: ["--profile-directory=Profile 1", `--uninstall-app-id=${OURS}`] }]);
});

test("tarayıcı komutuna başka seçenek geçmez", () => {
  const [s] = parseShortcuts(line(CHROME, `--uninstall-app-id=${OURS} --load-extension=C:\\x`));
  assert.deepEqual(s.args, [`--uninstall-app-id=${OURS}`]);
});
