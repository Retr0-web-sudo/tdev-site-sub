import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SubscriptionCheckout from "@/pages/SubscriptionCheckout";

const from = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from } }));
vi.mock("@/components/Navbar", () => ({ default: () => null }));
vi.mock("@/components/Footer", () => ({ default: () => null }));
vi.mock("@/components/Seo", () => ({ default: () => null }));
vi.mock("@/lib/currency", () => ({ useCurrency: () => ({ format: (n: number) => `$${n}` }) }));

const examplePlan = {
  id: "plan-1", name: "Example plan", price: 50, interval: "quarterly", features: [],
  item_count_min: 2, item_count_max: 3,
};
function mockPlan(plan: typeof examplePlan | null) {
  const single = vi.fn().mockResolvedValue({ data: plan });
  const eq = vi.fn().mockReturnValue({ single });
  const select = vi.fn().mockReturnValue({ eq });
  from.mockReturnValue({ select });
}
function openCheckout() {
  return render(
    <MemoryRouter initialEntries={["/subscription/checkout?plan=plan-1"]}>
      <SubscriptionCheckout />
    </MemoryRouter>,
  );
}

describe("Subscription checkout review", () => {
  beforeEach(() => from.mockReset());
  afterEach(cleanup);

  it("allows a plan preview without a payment or data write", async () => {
    mockPlan(examplePlan);
    openCheckout();
    expect(await screen.findByRole("heading", { name: "Preview Your Subscription" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("No subscription can be activated");
    expect(screen.getByText("Quarterly")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Full Name"), { target: { value: "Example person" } });
    fireEvent.change(screen.getByLabelText("Phone Number"), { target: { value: "Example number" } });
    fireEvent.change(screen.getByLabelText("Delivery Address"), { target: { value: "Example address" } });
    fireEvent.change(screen.getByLabelText("City"), { target: { value: "Example city" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview Payment Options" }));
    fireEvent.click(await screen.findByRole("button", { name: /Bank Transfer/ }));
    expect(screen.getByRole("button", { name: /Bank Transfer/ })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Review Order" }));
    const unavailable = await screen.findByRole("button", { name: "Payment Not Available" });
    expect(unavailable).toBeDisabled();
    fireEvent.click(unavailable);
    expect(from.mock.calls).toEqual([["subscription_plans"]]);
  });

  it("handles a missing plan rather than rendering a blank page", async () => {
    mockPlan(null);
    openCheckout();
    expect(await screen.findByRole("heading", { name: "Plan unavailable" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View plans" })).toHaveAttribute("href", "/subscription/plans");
  });
});
