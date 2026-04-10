import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import App from "./App";

beforeEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

test("renders AI summary button when user is logged in", () => {
  localStorage.setItem("token", "fake-token");
  localStorage.setItem("user", JSON.stringify({ email: "test@test.com" }));

  global.fetch = vi.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve([]),
    })
  );

  render(<App />);

  expect(screen.getByText(/generate ai summary/i)).toBeInTheDocument();
});

test("generates AI summary on button click", async () => {
  localStorage.setItem("token", "fake-token");
  localStorage.setItem("user", JSON.stringify({ email: "test@test.com" }));

  global.fetch = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        summary: {
          headline: "Mocked headline",
          urgent: ["Urgent mocked item"],
          upcoming: ["Upcoming mocked item"],
          completed: [],
          changes: [],
          recommendedAction: "Mocked recommended action",
        },
      }),
    });

  render(<App />);

  const button = screen.getByRole("button", { name: /generate ai summary/i });
  fireEvent.click(button);

  expect(screen.getByText(/generating/i)).toBeInTheDocument();

  await waitFor(() => {
    expect(screen.getByText(/mocked headline/i)).toBeInTheDocument();
  });

  expect(screen.getByText(/urgent mocked item/i)).toBeInTheDocument();
  expect(screen.getByText(/mocked recommended action/i)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: /regenerate summary/i })
  ).toBeInTheDocument();
});

test("shows an error when AI summary generation fails", async () => {
  localStorage.setItem("token", "fake-token");
  localStorage.setItem("user", JSON.stringify({ email: "test@test.com" }));

  global.fetch = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    })
    .mockResolvedValueOnce({
      ok: false,
      json: async () => ({
        error: "Failed to generate summary",
      }),
    });

  render(<App />);

  const button = screen.getByRole("button", { name: /generate ai summary/i });
  fireEvent.click(button);

  await waitFor(() => {
    expect(screen.getAllByText("Failed to generate summary").length).toBeGreaterThan(0);
  });
});

test("changes button text to regenerate summary after success", async () => {
  localStorage.setItem("token", "fake-token");
  localStorage.setItem("user", JSON.stringify({ email: "test@test.com" }));

  global.fetch = vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => [],
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        summary: "Test AI summary output",
      }),
    });

  render(<App />);

  const button = screen.getByRole("button", { name: /generate ai summary/i });
  fireEvent.click(button);

  await waitFor(() => {
    expect(
      screen.getByRole("button", { name: /regenerate summary/i })
    ).toBeInTheDocument();
  });
});