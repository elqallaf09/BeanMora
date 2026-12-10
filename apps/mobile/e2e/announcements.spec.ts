import { expect, test } from "@playwright/test";
import { openSettings } from "./settings";

test("opening and reloading the app does not fetch or display announcements", async ({ page }) => {
  let feedRequests = 0;
  await page.route("https://mobilefixture.supabase.co/**", async (route) => {
    if (new URL(route.request().url()).pathname.endsWith("/announcements")) {
      feedRequests++;
      await route.fulfill({ json: { id: "00000000-0000-4000-8000-000000000001", seq: 1, title: "أخبار بين مورا", body: "قهوة", recipe_id: null } });
      return;
    }
    await route.fulfill({ json: [] });
  });
  await page.goto("/");
  await openSettings(page);
  await page.reload();
  const panel = await openSettings(page);
  await panel.getByRole("button", { name: "تم", exact: true }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByText("أخبار بين مورا", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "قراءة الإعلان" })).toHaveCount(0);
  expect(feedRequests).toBe(0);
});

test("admin cancel sends nothing; a preview keeps the draft and confirm sends once", async ({
  page,
}) => {
  const user = {
    id: "11111111-1111-4111-8111-111111111111",
    aud: "authenticated",
    role: "authenticated",
    email: "admin@fixture.invalid",
    is_anonymous: false,
    app_metadata: { provider: "email" },
    user_metadata: {},
    identities: [],
    created_at: "2026-01-01T00:00:00Z",
  };
  const encode = (x: object) =>
    Buffer.from(JSON.stringify(x)).toString("base64url");
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = [
    encode({ alg: "HS256", typ: "JWT" }),
    encode({ sub: user.id, role: "authenticated", exp }),
    "isolated_signature",
  ].join(".");
  await page.addInitScript(
    ({ user, token, exp }) => {
      localStorage.setItem(
        "sb-mobilefixture-auth-token",
        JSON.stringify({
          access_token: token,
          refresh_token: "fixture",
          expires_at: exp,
          expires_in: 3600,
          token_type: "bearer",
          user,
        }),
      );
    },
    { user, token, exp },
  );
  const calls: string[] = [];
  await page.route("https://mobilefixture.supabase.co/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/auth/v1/user")) return route.fulfill({ json: user });
    if (path.endsWith("/user_roles"))
      return route.fulfill({ json: [{ role: "admin" }] });
    if (
      path.endsWith("/rpc/send_announcement_preview") ||
      path.endsWith("/rpc/publish_announcement")
    ) {
      calls.push(path.split("/").at(-1)!);
      return route.fulfill({ status: 204, body: "" });
    }
    return route.fulfill({ json: [] });
  });
  await page.goto("/");
  const panel = await openSettings(page);
  await panel.getByLabel("عنوان الإعلان", { exact: true }).fill("قهوة اليوم");
  await panel.getByLabel("نص الإعلان").fill("هذه مسودة");
  const broadcast = panel.getByRole("button", {
    name: "إرسال للكل",
    exact: true,
  });
  const confirm = panel.getByTestId("confirm-dialog");
  await broadcast.click();
  await confirm.getByRole("button", { name: "إلغاء", exact: true }).click();
  expect(calls).toEqual([]);
  await panel.getByRole("button", { name: "إرسال تجريبي لجهازي" }).click();
  await expect(
    panel.getByText("أُدرج الإشعار التجريبي لجهازك فقط."),
  ).toBeVisible();
  expect(calls).toEqual(["send_announcement_preview"]);
  await expect(panel.getByLabel("نص الإعلان")).toHaveValue("هذه مسودة");
  await broadcast.click();
  await confirm
    .getByRole("button", { name: "تأكيد الإرسال", exact: true })
    .click();
  await expect(panel.getByLabel("نص الإعلان")).toHaveValue("");
  expect(calls).toEqual(["send_announcement_preview", "publish_announcement"]);
});
