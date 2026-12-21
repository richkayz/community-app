import assert from "node:assert/strict";
import test from "node:test";
import { z } from "zod";
import { isSmtpConfigured, missingSmtpFields, optionalSmtpEmail, optionalSmtpString } from "./smtp-env.js";

const smtpFieldSchema = z.object({
  host: optionalSmtpString,
  user: optionalSmtpString,
  password: optionalSmtpString,
  from: optionalSmtpEmail,
});

test("empty optional SMTP values are treated as unconfigured", () => {
  const parsed = smtpFieldSchema.safeParse({ host: "", user: "  ", password: "", from: "" });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(isSmtpConfigured([parsed.data.host, parsed.data.user, parsed.data.password]), false);
    assert.equal(parsed.data.from, undefined);
  }
});

test("partial SMTP values are detected so validation can reject them", () => {
  const parsed = smtpFieldSchema.safeParse({ host: "smtp.example.com", user: "", password: "", from: "" });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(isSmtpConfigured([parsed.data.host, parsed.data.user, parsed.data.password]), true);
    assert.deepEqual(missingSmtpFields({ host: parsed.data.host, user: parsed.data.user, password: parsed.data.password }), ["user", "password"]);
  }
});
