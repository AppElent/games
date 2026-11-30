import type { Event } from "@sentry/react-native";

const processors: Array<(event: Event) => Event> = [];
const mockCaptureException = jest.fn();
jest.mock("@sentry/react-native", () => ({
	captureException: (...args: unknown[]) => mockCaptureException(...args),
	withScope: (callback: (scope: unknown) => void) =>
		callback({
			addEventProcessor: (processor: (event: Event) => Event) =>
				processors.push(processor),
		}),
}));

import { reportConvexCallFailure, reportError } from "./report";

beforeEach(() => {
	mockCaptureException.mockReset();
	processors.length = 0;
});

describe("reportError", () => {
	it("reports each thrown object once", () => {
		const error = new Error("x");
		reportError(error);
		reportError(error);
		expect(mockCaptureException).toHaveBeenCalledTimes(1);
	});
});

describe("reportConvexCallFailure", () => {
	it("sends the function name and error class once, never the message", () => {
		const error = new Error(
			"[CONVEX M(sessions:create)] [Request ID: 1] Server Error\nUncaught TypeError: jane@example.nl",
		);
		reportConvexCallFailure(error, {
			func: "sessions:create",
			kind: "mutation",
			errorClass: "TypeError",
		});
		// The screen's own catch reporting the same error must not resend it.
		reportError(error);
		expect(mockCaptureException).toHaveBeenCalledTimes(1);
		expect(mockCaptureException).toHaveBeenCalledWith(error);

		const event = processors[0]?.({
			exception: { values: [{ type: "Error", value: error.message }] },
		});
		expect(JSON.stringify(event)).not.toContain("jane");
		expect(event).toMatchObject({
			tags: { func: "sessions:create", func_type: "mutation" },
			exception: {
				values: [
					{
						type: "ConvexCallFailed",
						value: "sessions:create: TypeError (message withheld)",
					},
				],
			},
		});
	});
});
