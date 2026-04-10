import request from "supertest";
import jwt from "jsonwebtoken";
import { createRequire } from "module";
import { describe, test, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcrypt";
import app from "../app.js";

const require = createRequire(import.meta.url);
const openai = require("../src/lib/openai");
const prisma = require("../src/lib/prisma");

const makeToken = () =>
    jwt.sign({ userId: 1, email: "test@test.com" }, process.env.JWT_SECRET);

describe("Backend routes", () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    test("rejects protected route without token", async () => {
        const res = await request(app).get("/events");

        expect(res.status).toBe(401);
        expect(res.body.error).toBe("Access token required");
    });

    test("rejects AI summary request when events array is empty", async () => {
        const token = jwt.sign(
            { userId: 1, email: "test@test.com" },
            process.env.JWT_SECRET
        );

        const res = await request(app)
            .post("/ai-summary")
            .set("Authorization", `Bearer ${token}`)
            .send({ events: [] });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe("Events array is required");
    });

    test("returns 500 when OpenAI summary generation fails", async () => {
        const token = jwt.sign(
            { userId: 1, email: "test@test.com" },
            process.env.JWT_SECRET
        );

        vi.spyOn(openai.chat.completions, "create").mockRejectedValueOnce(
            new Error("OpenAI blew up")
        );

        const res = await request(app)
            .post("/ai-summary")
            .set("Authorization", `Bearer ${token}`)
            .send({
                events: [
                    {
                        title: "Doctor appointment",
                        description: "Follow-up visit",
                        eventDate: "2026-04-08T10:30:00.000Z",
                        status: "scheduled",
                    },
                ],
            });

        expect(res.status).toBe(500);
        expect(res.body.error).toBe("AI summary failed");
    });

    test("returns structured summary when OpenAI succeeds", async () => {
        const token = jwt.sign(
            { userId: 1, email: "test@test.com" },
            process.env.JWT_SECRET
        );

        vi.spyOn(openai.chat.completions, "create").mockResolvedValueOnce({
            choices: [
                {
                    message: {
                        content: JSON.stringify({
                            headline: "Mocked headline",
                            urgent: ["Urgent mocked item"],
                            upcoming: ["Upcoming mocked item"],
                            completed: ["Completed mocked item"],
                            changes: ["Changed mocked item"],
                            recommendedAction: "Mocked recommended action",
                        }),
                    },
                },
            ],
        });

        const res = await request(app)
            .post("/ai-summary")
            .set("Authorization", `Bearer ${token}`)
            .send({
                events: [
                    {
                        title: "Doctor appointment",
                        description: "Follow-up visit",
                        eventDate: "2026-04-08T10:30:00.000Z",
                        status: "scheduled",
                    },
                ],
            });

        expect(res.status).toBe(200);
        expect(res.body.summary.headline).toBe("Mocked headline");
        expect(res.body.summary.urgent).toEqual(["Urgent mocked item"]);
        expect(res.body.summary.recommendedAction).toBe("Mocked recommended action");
    });

    test("rejects login when user does not exist", async () => {
        vi.spyOn(prisma.user, "findUnique").mockResolvedValueOnce(null);

        const res = await request(app)
            .post("/login")
            .send({
                email: "fake@test.com",
                password: "123456",
            });

        expect(res.status).toBe(401);
        expect(res.body.error).toBe("Invalid email or password");
    });

    test("rejects login when password is incorrect", async () => {
        vi.spyOn(prisma.user, "findUnique").mockResolvedValueOnce({
            id: 1,
            email: "test@test.com",
            password: "hashed-password",
        });

        vi.spyOn(bcrypt, "compare").mockResolvedValueOnce(false);

        const res = await request(app)
            .post("/login")
            .send({
                email: "test@test.com",
                password: "wrong-password",
            });

        expect(res.status).toBe(401);
        expect(res.body.error).toBe("Invalid email or password");
    });

    test("logs in successfully with correct credentials", async () => {
        vi.spyOn(prisma.user, "findUnique").mockResolvedValueOnce({
            id: 1,
            email: "test@test.com",
            password: "hashed-password",
        });

        vi.spyOn(bcrypt, "compare").mockResolvedValueOnce(true);

        const res = await request(app)
            .post("/login")
            .send({
                email: "test@test.com",
                password: "correct-password",
            });

        expect(res.status).toBe(200);
        expect(res.body.token).toBeDefined();
        expect(res.body.user.email).toBe("test@test.com");
    });

    test("creates an event and notification for an authenticated user", async () => {
        const token = makeToken();

        vi.spyOn(prisma.event, "create").mockResolvedValueOnce({
            id: 101,
            title: "Doctor appointment",
            description: "Follow-up visit",
            eventDate: new Date("2026-04-08T10:30:00.000Z"),
            userId: 1,
        });

        vi.spyOn(prisma.notification, "create").mockResolvedValueOnce({
            id: 201,
            message: "Reminder for event: Doctor appointment",
            type: "reminder",
            status: "pending",
            eventId: 101,
        });

        const res = await request(app)
            .post("/events")
            .set("Authorization", `Bearer ${token}`)
            .send({
                title: "Doctor appointment",
                description: "Follow-up visit",
                eventDate: "2026-04-08T10:30:00.000Z",
            });

        expect(res.status).toBe(200);
        expect(res.body.event.title).toBe("Doctor appointment");
        expect(res.body.notification.message).toBe(
            "Reminder for event: Doctor appointment"
        );
    });

    test("rejects event status update when status is invalid", async () => {
        const token = makeToken();

        const res = await request(app)
            .patch("/events/1/status")
            .set("Authorization", `Bearer ${token}`)
            .send({ status: "in-progress" });

        expect(res.status).toBe(400);
        expect(res.body.error).toBe(
            "Invalid status. Use scheduled, completed, or cancelled."
        );
    });

    test("returns 404 when updating status for an event that does not exist", async () => {
        const token = makeToken();

        vi.spyOn(prisma.event, "findFirst").mockResolvedValueOnce(null);

        const res = await request(app)
            .patch("/events/999/status")
            .set("Authorization", `Bearer ${token}`)
            .send({ status: "completed" });

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("Event not found");
    });

    test("returns 404 when marking a notification as read and it does not exist", async () => {
        const token = makeToken();

        vi.spyOn(prisma.notification, "findFirst").mockResolvedValueOnce(null);

        const res = await request(app)
            .patch("/notifications/999/read")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(404);
        expect(res.body.error).toBe("Notification not found");
    });

    test("updates event status successfully", async () => {
        const token = makeToken();

        vi.spyOn(prisma.event, "findFirst").mockResolvedValueOnce({
            id: 1,
            userId: 1,
            status: "scheduled",
        });

        vi.spyOn(prisma.event, "update").mockResolvedValueOnce({
            id: 1,
            userId: 1,
            status: "completed",
        });

        const res = await request(app)
            .patch("/events/1/status")
            .set("Authorization", `Bearer ${token}`)
            .send({ status: "completed" });

        expect(res.status).toBe(200);
        expect(res.body.status).toBe("completed");
    });

    test("marks notification as read successfully", async () => {
        const token = makeToken();

        vi.spyOn(prisma.notification, "findFirst").mockResolvedValueOnce({
            id: 1,
            status: "pending",
            event: { userId: 1 },
        });

        vi.spyOn(prisma.notification, "update").mockResolvedValueOnce({
            id: 1,
            status: "read",
        });

        const res = await request(app)
            .patch("/notifications/1/read")
            .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(200);
        expect(res.body.status).toBe("read");
    });

    test("registers a user successfully", async () => {
        vi.spyOn(bcrypt, "hash").mockResolvedValueOnce("hashed-password");

        vi.spyOn(prisma.user, "create").mockResolvedValueOnce({
            id: 1,
            email: "newuser@test.com",
            password: "hashed-password",
        });

        const res = await request(app)
            .post("/register")
            .send({
                email: "newuser@test.com",
                password: "123456",
            });

        expect(res.status).toBe(200);
        expect(res.body.email).toBe("newuser@test.com");
    });

    test("returns 500 when register fails", async () => {
        vi.spyOn(bcrypt, "hash").mockResolvedValueOnce("hashed-password");

        vi.spyOn(prisma.user, "create").mockRejectedValueOnce(
            new Error("Unique constraint failed")
        );

        const res = await request(app)
            .post("/register")
            .send({
                email: "existing@test.com",
                password: "123456",
            });

        expect(res.status).toBe(500);
        expect(res.body.error).toBe("Unique constraint failed");
    });

});