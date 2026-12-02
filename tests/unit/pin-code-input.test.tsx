// @vitest-environment jsdom
import * as React from "react";
import { afterEach, describe, it, expect } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { PinCodeInput } from "@/components/ui/pin-code-input";
afterEach(cleanup);
function Fixture() {
  const [v, set] = React.useState("");
  return <PinCodeInput aria-label="PIN" value={v} onValueChange={set} />;
}
describe("Bencho adapted PIN field", () => {
  it("uses one accessible field, accepts leading zeros, and masks all six cells", () => {
    const { container } = render(<Fixture />);
    const input = screen.getByLabelText("PIN");
    fireEvent.change(input, { target: { value: "012345" } });
    expect(input).toHaveValue("012345");
    expect(input).toHaveAttribute("type", "password");
    expect(container.querySelectorAll("input")).toHaveLength(1);
    expect(container.textContent).not.toContain("012345");
  });
  it("filters non digits and never accepts more than six", () => {
    render(<Fixture />);
    const input = screen.getByLabelText("PIN");
    fireEvent.change(input, { target: { value: "0a12345678" } });
    expect(input).toHaveValue("012345");
  });
});
