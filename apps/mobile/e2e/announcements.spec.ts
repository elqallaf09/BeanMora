import { expect, test } from "@playwright/test";

test("a guest can read every announcement in order without enabling push", async ({
  page,
}) => {
  const posts = [
    {
      id: "00000000-0000-4000-8000-000000000001",
      seq: 1,
      title: "أخبار بين مورا",
      body: "أضفنا وصفة ترشيح جديدة.",
      recipe_id: null,
    },
    {
      id: "00000000-0000-4000-8000-000000000002",
      seq: 2,
      title: "الإعلان الثاني",
      body: "تتوفر الآن وصفة أخرى.",
      recipe_id: null,
    },
  ];
  let registeredDevices = 0;
  const cursors: number[] = [];
  await page.route("https://mobilefixture.supabase.co/**", async (route) => {
    const url = new URL(route.request().url());
    let rows: typeof posts = [];
    if (url.pathname.endsWith("/announcements")) {
      const cursor = Number(url.searchParams.get("seq")?.replace("gt.", ""));
      cursors.push(cursor);
      rows = posts.filter((post) => post.seq > cursor).slice(0, 1);
    }
    if (url.pathname.endsWith("/rpc/sync_announcement_device"))
      registeredDevices++;
    await route.fulfill({ json: rows });
  });
  await page.goto("/");
  const read = page.getByRole("button", { name: "قراءة الإعلان" });
  for (const post of posts) {
    await expect(page.getByText(post.title, { exact: true })).toBeVisible();
    await read.click();
    await expect(page.getByText(post.body, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "تم", exact: true }).click();
  }
  await expect(read).toHaveCount(0);
  cursors.length = 0;
  await page.reload();
  await expect.poll(() => cursors).toContain(2);
  await expect(read).toHaveCount(0);
  expect(registeredDevices).toBe(0);
});
