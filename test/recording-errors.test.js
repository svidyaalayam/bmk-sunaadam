import test from "node:test";
import assert from "node:assert/strict";
import { getMicrophoneAccessErrorMessage } from "../src/recordingErrors.js";

test("microphone permission errors explain how to recover", () => {
  assert.match(
    getMicrophoneAccessErrorMessage({ name: "NotAllowedError" }),
    /Allow microphone access/,
  );
});

test("missing microphone errors tell the user what to check", () => {
  assert.match(
    getMicrophoneAccessErrorMessage({ name: "NotFoundError" }),
    /No microphone was found/,
  );
});

test("unknown microphone errors preserve the browser error message", () => {
  assert.equal(
    getMicrophoneAccessErrorMessage(new Error("Device setup failed")),
    "Device setup failed",
  );
});
