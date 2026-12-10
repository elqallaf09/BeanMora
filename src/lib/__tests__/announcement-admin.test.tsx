import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { AnnouncementForm } from "@/app/[locale]/(app)/admin/announcement-form";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ rpc }) }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));

it("keeps a preview private, preserves its draft, and requires confirmation on every broadcast attempt", async () => {
  rpc.mockReset();
  render(<AnnouncementForm />);
  fireEvent.change(screen.getByLabelText("title"), {
    target: { value: "Coffee" },
  });
  fireEvent.change(screen.getByLabelText("body"), {
    target: { value: "Private draft" },
  });
  fireEvent.click(screen.getByRole("button", { name: "send" }));
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "cancel",
    }),
  );
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ error: { message: "TEST_DEVICE_REQUIRED" } });
  fireEvent.click(screen.getByRole("button", { name: "preview" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("deviceRequired");
  rpc.mockResolvedValueOnce({ error: null });
  fireEvent.click(screen.getByRole("button", { name: "preview" }));
  expect(await screen.findByRole("status")).toHaveTextContent("previewQueued");
  expect(rpc.mock.calls[1]).toEqual(rpc.mock.calls[0]);
  expect(rpc.mock.calls[0][0]).toBe("send_announcement_preview");
  expect(screen.getByLabelText("body")).toHaveValue("Private draft");
  for (const result of [{ error: { message: "offline" } }, { error: null }]) {
    rpc.mockResolvedValueOnce(result);
    fireEvent.click(screen.getByRole("button", { name: "send" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Coffee")).toBeInTheDocument();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "confirmSend" }),
    );
    if (result.error)
      expect(await screen.findByRole("alert")).toHaveTextContent("error");
    else
      await waitFor(() =>
        expect(screen.getByRole("status")).toHaveTextContent("published"),
      );
  }
  expect(rpc.mock.calls[2]).toEqual(rpc.mock.calls[3]);
  expect(rpc.mock.calls[2][0]).toBe("publish_announcement");
  expect(rpc.mock.calls[0][1].p_id).not.toBe(rpc.mock.calls[2][1].p_id);
  expect(screen.getByLabelText("body")).toHaveValue("");
});
