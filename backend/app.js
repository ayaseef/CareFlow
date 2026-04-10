require("dotenv").config();

const express = require("express");
const cors = require("cors");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");
const openai = require("./src/lib/openai");

const app = express();

app.use(
    cors({
        origin: "http://localhost:5173",
    })
);
app.use(express.json());

const prisma = require("./src/lib/prisma");

function authenticateToken(req, res, next) {
    const authHeader = req.headers["authorization"];
    const token = authHeader && authHeader.split(" ")[1];

    if (!token) {
        return res.status(401).json({ error: "Access token required" });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        return res.status(403).json({ error: "Invalid or expired token" });
    }
}

app.get("/", (req, res) => {
    res.send("CareFlow backend is running 🚀");
});

app.post("/register", async (req, res) => {
    try {
        const { email, password } = req.body;

        const hashedPassword = await bcrypt.hash(password, 10);

        const user = await prisma.user.create({
            data: {
                email,
                password: hashedPassword,
            },
        });

        res.json(user);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

app.post("/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        const user = await prisma.user.findUnique({
            where: { email },
        });

        if (!user) {
            return res.status(401).json({ error: "Invalid email or password" });
        }

        const passwordMatch = await bcrypt.compare(password, user.password);

        if (!passwordMatch) {
            return res.status(401).json({ error: "Invalid email or password" });
        }

        const token = jwt.sign(
            {
                userId: user.id,
                email: user.email,
            },
            process.env.JWT_SECRET,
            { expiresIn: "1h" }
        );

        res.json({
            message: "Login successful",
            token,
            user: {
                id: user.id,
                email: user.email,
            },
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

app.get("/users", async (req, res) => {
    try {
        const users = await prisma.user.findMany();
        res.json(users);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

app.post("/events", authenticateToken, async (req, res) => {
    try {
        const { title, description, eventDate } = req.body;

        const event = await prisma.event.create({
            data: {
                title,
                description,
                eventDate: new Date(eventDate),
                userId: req.user.userId,
            },
        });

        const notification = await prisma.notification.create({
            data: {
                message: `Reminder for event: ${event.title}`,
                type: "reminder",
                status: "pending",
                eventId: event.id,
            },
        });

        res.json({ event, notification });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

app.get("/events", authenticateToken, async (req, res) => {
    try {
        const events = await prisma.event.findMany({
            where: {
                userId: req.user.userId,
            },
            include: {
                user: true,
                notifications: true,
            },
            orderBy: {
                eventDate: "asc",
            },
        });

        res.json(events);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

app.get("/notifications", authenticateToken, async (req, res) => {
    try {
        const notifications = await prisma.notification.findMany({
            where: {
                event: {
                    userId: req.user.userId,
                },
            },
            include: {
                event: true,
            },
            orderBy: {
                createdAt: "desc",
            },
        });

        res.json(notifications);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

app.patch("/events/:id/status", authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const validStatuses = ["scheduled", "completed", "cancelled"];

        if (!validStatuses.includes(status)) {
            return res.status(400).json({
                error: "Invalid status. Use scheduled, completed, or cancelled.",
            });
        }

        const existingEvent = await prisma.event.findFirst({
            where: {
                id: Number(id),
                userId: req.user.userId,
            },
        });

        if (!existingEvent) {
            return res.status(404).json({ error: "Event not found" });
        }

        const updatedEvent = await prisma.event.update({
            where: { id: Number(id) },
            data: { status },
        });

        res.json(updatedEvent);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

app.patch("/notifications/:id/read", authenticateToken, async (req, res) => {
    try {
        const { id } = req.params;

        const notification = await prisma.notification.findFirst({
            where: {
                id: Number(id),
                event: {
                    userId: req.user.userId,
                },
            },
        });

        if (!notification) {
            return res.status(404).json({ error: "Notification not found" });
        }

        const updatedNotification = await prisma.notification.update({
            where: { id: Number(id) },
            data: { status: "read" },
        });

        res.json(updatedNotification);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: error.message });
    }
});

app.post("/ai-summary", authenticateToken, async (req, res) => {
    try {
        const { events } = req.body;

        if (!events || !Array.isArray(events) || events.length === 0) {
            return res.status(400).json({ error: "Events array is required" });
        }

        const formattedEvents = events
            .map((event, index) => {
                return `${index + 1}. Title: ${event.title || "Untitled"}
                    Description: ${event.description || "No description"}
                    Date: ${event.eventDate || "No date"}
                    Status: ${event.status || "unknown"}`;
            }).join("\n\n");

        const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: [
                {
                    role: "system",
                    content: `You are a care coordination assistant.
                    Return ONLY valid JSON.
                    Do not use markdown.
                    Do not include code fences.
                    Summarize the care events into this exact shape:

                        {
                        "headline": "short dashboard headline",
                        "urgent": ["string"],
                        "upcoming": ["string"],
                        "completed": ["string"],
                        "changes": ["string"],
                        "recommendedAction": "short next-step sentence"
                        }

                        Rules:
                        - Keep it concise and product-like.
                        - "urgent", "upcoming", "completed", and "changes" must always be arrays.
                        - If a section has no items, return an empty array.
                        - Keep headline under 12 words.
                        - recommendedAction should be one sentence max.`
                },
                {
                    role: "user",
                    content: `Here are the care events:\n\n${formattedEvents}`,
                },
            ],
        });

        const raw = response.choices?.[0]?.message?.content || "{}";

        let summary;
        try {
            summary = JSON.parse(raw);
        } catch {
            summary = {
                headline: "Care summary generated",
                urgent: [],
                upcoming: [],
                completed: [],
                changes: [],
                recommendedAction: raw,
            };
        }

        res.json({ summary });
    } catch (error) {
        console.error("AI summary error:", error);
        res.status(500).json({ error: "AI summary failed" });
    }
});

module.exports = app;
