import { useEffect, useState } from "react";
import { Toaster, toast } from "react-hot-toast";
import {
  Activity,
  Bell,
  CalendarDays,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  Sparkles,
} from "lucide-react";
import "./App.css";

const API = "http://localhost:3001";

function App() {
  const getStoredUser = () => {
    try {
      const raw = localStorage.getItem("user");
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      console.error("Failed to parse stored user:", error);
      localStorage.removeItem("user");
      return null;
    }
  };

  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [user, setUser] = useState(getStoredUser);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [events, setEvents] = useState([]);
  const [notifications, setNotifications] = useState([]);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [filter, setFilter] = useState("all");

  const [loadingEvents, setLoadingEvents] = useState(false);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const [aiSummary, setAiSummary] = useState(null);
  const [isSummaryLoading, setIsSummaryLoading] = useState(false);

  const authenticatedFetch = async (url, options = {}) => {
    const headers = {
      ...(options.headers || {}),
      Authorization: `Bearer ${token}`,
    };

    const res = await fetch(url, {
      ...options,
      headers,
    });

    if (!res.ok) {
      let message = "Request failed";
      try {
        const errorData = await res.json();
        message = errorData.error || message;
      } catch {
        // ignore json parse failure
      }
      throw new Error(message);
    }

    return res;
  };

  const login = async () => {
    setErrorMessage("");

    try {
      const res = await fetch(`${API}/login`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Login failed");
      }

      if (!data.token || !data.user) {
        throw new Error("Invalid login response");
      }

      setToken(data.token);
      setUser(data.user);

      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));
    } catch (error) {
      console.error("Login error:", error);
      const message = error.message || "Something went wrong during login";
      setErrorMessage(message);
      toast.error(message);
    }
  };

  const logout = () => {
    setToken("");
    setUser(null);
    setEvents([]);
    setNotifications([]);
    setEmail("");
    setPassword("");
    setTitle("");
    setDescription("");
    setEventDate("");
    setErrorMessage("");
    setAiSummary(null);

    localStorage.removeItem("token");
    localStorage.removeItem("user");
  };

  const fetchEvents = async () => {
    if (!token) return;

    setLoadingEvents(true);
    setErrorMessage("");

    try {
      const res = await authenticatedFetch(`${API}/events`);
      const data = await res.json();
      setEvents(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Fetch events error:", error);
      setEvents([]);
      setErrorMessage(error.message || "Failed to load events");
      toast.error(error.message || "Failed to load events");
    } finally {
      setLoadingEvents(false);
    }
  };

  const fetchNotifications = async () => {
    if (!token) return;

    setLoadingNotifications(true);
    setErrorMessage("");

    try {
      const res = await authenticatedFetch(`${API}/notifications`);
      const data = await res.json();
      setNotifications(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Fetch notifications error:", error);
      setNotifications([]);
      setErrorMessage(error.message || "Failed to load notifications");
      toast.error(error.message || "Failed to load alerts");
    } finally {
      setLoadingNotifications(false);
    }
  };

  const createEvent = async () => {
    if (!title.trim() || !eventDate) {
      const message = "Please enter a title and event date.";
      setErrorMessage(message);
      toast.error(message);
      return;
    }

    setErrorMessage("");

    try {
      await authenticatedFetch(`${API}/events`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          eventDate: new Date(eventDate).toISOString(),
        }),
      });

      toast.success("Care task created");

      setTitle("");
      setDescription("");
      setEventDate("");

      await Promise.all([fetchEvents(), fetchNotifications()]);
    } catch (error) {
      console.error("Create event error:", error);
      setErrorMessage(error.message || "Failed to create event");
      toast.error(error.message || "Failed to create event");
    }
  };

  const updateStatus = async (id, status) => {
    setErrorMessage("");

    try {
      await authenticatedFetch(`${API}/events/${id}/status`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status }),
      });
      toast.success(`Task marked ${status}`);

      await fetchEvents();
    } catch (error) {
      console.error("Update status error:", error);
      setErrorMessage(error.message || "Failed to update event status");
      toast.error(error.message || "Failed to update event status");
    }
  };

  const markNotificationAsRead = async (id) => {
    setErrorMessage("");

    try {
      await authenticatedFetch(`${API}/notifications/${id}/read`, {
        method: "PATCH",
      });

      toast.success("Alert marked as read");

      await fetchNotifications();
    } catch (error) {
      console.error("Mark notification read error:", error);
      setErrorMessage(error.message || "Failed to update notification");
      toast.error(error.message || "Failed to update alert");
    }
  };

  const sortedNotifications = [...notifications].sort((a, b) => {
    const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return dateB - dateA;
  });

  useEffect(() => {
    if (!token) return;

    Promise.all([fetchEvents(), fetchNotifications()]).catch((error) => {
      console.error("Initial data load error:", error);
    });
  }, [token]);

  const filteredEvents =
    filter === "all"
      ? events
      : events.filter((event) => event.status === filter);


  const urgentEvents = events.filter((event) => event.status === "scheduled");
  const unreadAlerts = notifications.filter(
    (notification) => notification.status !== "read"
  );

  const needsAttentionItems = [
    ...urgentEvents.map((event) => ({
      id: `event-${event.id}`,
      type: "task",
      title: event.title,
      detail: event.eventDate
        ? `Scheduled for ${new Date(event.eventDate).toLocaleString()}`
        : "Scheduled task",
    })),
    ...unreadAlerts.map((notification) => ({
      id: `notification-${notification.id}`,
      type: "alert",
      title: notification.type || "Care alert",
      detail: (notification.message || "").replace("Reminder for event: ", ""),
    })),
  ];

  const SkeletonRows = ({ count = 3 }) => (
    <div className="skeleton-list">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="skeleton-card">
          <div className="skeleton-line skeleton-line-title" />
          <div className="skeleton-line skeleton-line-body" />
          <div className="skeleton-line skeleton-line-body short" />
        </div>
      ))}
    </div>
  );

  const handleGenerateSummary = async () => {
    try {
      setIsSummaryLoading(true);
      setAiSummary(null);
      setErrorMessage("");

      const response = await authenticatedFetch(`${API}/ai-summary`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ events }),
      });

      const data = await response.json();
      setAiSummary(data.summary || null);
    } catch (error) {
      console.error("Summary error:", error);
      setErrorMessage(error.message || "Failed to generate summary");
      toast.error(error.message || "Failed to generate summary");
    } finally {
      setIsSummaryLoading(false);
    }
  };

  const fallbackSummary = {
    headline: "Today’s care overview",

    urgent:
      notifications.filter((n) => n.status !== "read").length > 0
        ? [
          `${notifications.filter((n) => n.status !== "read").length} open alert${notifications.filter((n) => n.status !== "read").length === 1 ? "" : "s"
          } need attention.`,
        ]
        : [],

    upcoming: events
      .filter((event) => event.status === "scheduled")
      .slice(0, 3)
      .map(
        (event) =>
          `${event.title} — ${event.eventDate
            ? new Date(event.eventDate).toLocaleString()
            : "No date"
          }`
      ),

    completed: events
      .filter((event) => event.status === "completed")
      .slice(0, 3)
      .map((event) => `${event.title} completed.`),

    changes: events
      .filter((event) => event.status === "cancelled")
      .slice(0, 3)
      .map((event) => `${event.title} cancelled.`),

    recommendedAction:
      notifications.filter((n) => n.status !== "read").length > 0
        ? "Review open alerts first."
        : events.some((e) => e.status === "scheduled")
          ? "Stay on top of upcoming scheduled tasks."
          : "Everything looks stable right now.",
  };

  const displayedSummary = aiSummary || fallbackSummary;

  const getDisplayName = () => {
    if (user?.name && user.name.trim()) return user.name.trim();

    if (user?.email) {
      const localPart = user.email.split("@")[0] || "";
      const cleaned = localPart
        .replace(/[._-]+/g, " ")
        .replace(/\b\w/g, (char) => char.toUpperCase());

      return cleaned || "there";
    }

    return "there";
  };

  const getGreeting = () => {
    const hour = new Date().getHours();

    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
  };

  const displayName = getDisplayName();
  const greeting = getGreeting();

  return (
    <div className="app">
      <Toaster
        position="top-right"
        toastOptions={{
          style: {
            background: "#18213b",
            color: "#f4f7ff",
            border: "1px solid #2a355c",
          },
        }}
      />
      <div className="container">
        <div className="app-header">
          <div className="hero">
            <div className="hero-row">
              <div className="hero-brand">
                <h1 className="hero-title">CareFlow</h1>
                <span className="hero-badge">AI</span>
              </div>
            </div>

            <p className="hero-subtitle">
              AI-powered care coordination platform
            </p>
          </div>

          <div className="account-panel">
            {!token ? (
              <div className="account-card">
                <p className="account-label">Welcome back</p>
                <div className="account-login-row">
                  <input
                    placeholder="Email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <input
                    placeholder="Password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <button onClick={login}>Login</button>
                </div>
              </div>
            ) : (
              <div className="account-card logged-in">
                <div className="account-user-block">
                  <p className="status-pill">Coordinator online</p>
                  <p className="account-greeting">
                    {greeting}, {displayName}
                  </p>
                  <p className="account-email">Signed in as {user?.email}</p>
                </div>

                <button className="logout-btn" onClick={logout}>
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>

        {errorMessage && (
          <div className="card" style={{ borderColor: "#ff5b6e" }}>
            <p style={{ margin: 0 }}>{errorMessage}</p>
          </div>
        )}

        {token && (
          <>
            <div className="summary-grid">
              <div className="summary-card">
                <div className="summary-card-top">
                  <span className="summary-icon">
                    <ClipboardList size={18} />
                  </span>
                  <p className="summary-label">Active Tasks</p>
                </div>
                <h3>{events.length}</h3>
              </div>

              <div className="summary-card">
                <div className="summary-card-top">
                  <span className="summary-icon">
                    <CalendarDays size={18} />
                  </span>
                  <p className="summary-label">Scheduled</p>
                </div>
                <h3>{events.filter((event) => event.status === "scheduled").length}</h3>
              </div>

              <div className="summary-card">
                <div className="summary-card-top">
                  <span className="summary-icon">
                    <CheckCircle2 size={18} />
                  </span>
                  <p className="summary-label">Completed</p>
                </div>
                <h3>{events.filter((event) => event.status === "completed").length}</h3>
              </div>

              <div className="summary-card">
                <div className="summary-card-top">
                  <span className="summary-icon">
                    <Bell size={18} />
                  </span>
                  <p className="summary-label">Open Alerts</p>
                </div>
                <h3>
                  {notifications.filter((notification) => notification.status !== "read").length}
                </h3>
              </div>
            </div>

            <div className="card ai-summary-card">
              <div className="section-header">
                <div>
                  <h2 className="section-title-with-icon">
                    <Sparkles size={20} />
                    <span>AI Daily Summary</span>
                  </h2>
                  <p>Auto-generated snapshot of today’s care activity.</p>
                </div>

                <button onClick={handleGenerateSummary} disabled={isSummaryLoading}>
                  {isSummaryLoading ? (
                    <span className="loading-inline">
                      <span className="spinner" />
                      Generating...
                    </span>
                  ) : aiSummary ? (
                    "Regenerate Summary"
                  ) : (
                    "Generate AI Summary"
                  )}
                </button>
              </div>

              <div className="ai-summary-content">
                <div className="ai-summary-header-row">
                  <h3 className="ai-summary-headline">{displayedSummary.headline}</h3>
                </div>

                <div className="ai-summary-grid">
                  <div className="ai-summary-section">
                    <p className="ai-summary-section-title">⚠ Urgent</p>
                    {displayedSummary.urgent?.length ? (
                      <ul>
                        {displayedSummary.urgent.map((item, index) => (
                          <li key={`urgent-${index}`}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="ai-summary-empty">No urgent items.</p>
                    )}
                  </div>

                  <div className="ai-summary-section">
                    <p className="ai-summary-section-title">📅 Upcoming</p>

                    {displayedSummary.upcoming?.length ? (
                      <ul>
                        {displayedSummary.upcoming.map((item, index) => (
                          <li key={`upcoming-${index}`}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="ai-summary-empty">No upcoming items.</p>
                    )}
                  </div>

                  <div className="ai-summary-section">
                    <p className="ai-summary-section-title">✅ Completed</p>

                    {displayedSummary.completed?.length ? (
                      <ul>
                        {displayedSummary.completed.map((item, index) => (
                          <li key={`completed-${index}`}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="ai-summary-empty">No completed items.</p>
                    )}
                  </div>

                  <div className="ai-summary-section">
                    <p className="ai-summary-section-title">🔄 Changes</p>
                    {displayedSummary.changes?.length ? (
                      <ul>
                        {displayedSummary.changes.map((item, index) => (
                          <li key={`changes-${index}`}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="ai-summary-empty">No recent changes.</p>
                    )}
                  </div>
                </div>

                <div className="ai-summary-action">
                  <p className="ai-summary-section-title">Recommended Action</p>
                  <p className="ai-summary-action-text">
                    {displayedSummary.recommendedAction}
                  </p>
                </div>
              </div>
            </div>

            <div className="card attention-card">
              <div className="section-header">
                <div>
                  <h2 className="section-title-with-icon">
                    <CircleAlert size={20} />
                    <span>Needs Attention</span>
                  </h2>
                  <p>Items that may need follow-up soon.</p>
                </div>
              </div>

              {needsAttentionItems.length === 0 ? (
                <p className="empty-state">Everything looks up to date.</p>
              ) : (
                <div className="attention-list">
                  {needsAttentionItems.slice(0, 5).map((item) => (
                    <div key={item.id} className="attention-item">
                      <div className="attention-badge">
                        {item.type === "alert" ? "Alert" : "Task"}
                      </div>
                      <div className="attention-content">
                        <p className="attention-title">{item.title}</p>
                        <p className="attention-detail">{item.detail}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="card create-card">
              <div className="section-header">
                <div>
                  <h2 className="section-title-with-icon">
                    <CalendarDays size={20} />
                    <span>Add Care Task</span>
                  </h2>
                  <p>Create a task, reminder, or follow-up item for the care timeline.</p>
                </div>
              </div>

              <div className="form-row">
                <input
                  placeholder="Title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                <input
                  placeholder="Description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <input
                  type="datetime-local"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                />
                <button onClick={createEvent}>Add Task</button>
              </div>

              <div className="filter-row">
                <button
                  className={filter === "all" ? "filter-btn active" : "filter-btn"}
                  onClick={() => setFilter("all")}
                >
                  All
                </button>
                <button
                  className={
                    filter === "scheduled" ? "filter-btn active" : "filter-btn"
                  }
                  onClick={() => setFilter("scheduled")}
                >
                  Scheduled
                </button>
                <button
                  className={
                    filter === "completed" ? "filter-btn active" : "filter-btn"
                  }
                  onClick={() => setFilter("completed")}
                >
                  Completed
                </button>
                <button
                  className={
                    filter === "cancelled" ? "filter-btn active" : "filter-btn"
                  }
                  onClick={() => setFilter("cancelled")}
                >
                  Cancelled
                </button>
              </div>
            </div>

            <div className="grid">
              <div className="card">
                <div className="section-header">
                  <div>
                    <h2 className="section-title-with-icon">
                      <Activity size={20} />
                      <span>Care Timeline</span>
                    </h2>
                    <p>Track care tasks, appointments, and follow-ups in one place.</p>
                  </div>
                </div>

                {loadingEvents ? (
                  <SkeletonRows count={3} />
                ) : filteredEvents.length === 0 ? (
                  <p className="empty-state">No events yet.</p>
                ) : (
                  <div className="list">
                    {filteredEvents.map((event) => (
                      <div key={event.id} className="item">
                        <div className="item-top">
                          <div>
                            <p className="item-title">{event.title}</p>
                            <p className="item-subtext">{event.description}</p>
                            <p className="meta">
                              Event Date:{" "}
                              {event.eventDate
                                ? new Date(event.eventDate).toLocaleString()
                                : "No date"}
                            </p>
                          </div>

                          <span className={`badge ${event.status}`}>
                            {event.status}
                          </span>
                        </div>

                        <div className="button-group">
                          <button
                            onClick={() => updateStatus(event.id, "completed")}
                          >
                            Complete
                          </button>
                          <button
                            className="secondary-btn"
                            onClick={() => updateStatus(event.id, "cancelled")}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card notifications-card">
                <div className="section-header">
                  <div>
                    <h2 className="section-title-with-icon">
                      <Bell size={20} />
                      <span>Care Alerts</span>
                    </h2>
                    <p>Important reminders and updates tied to care activity.</p>
                  </div>
                </div>

                {loadingNotifications ? (
                  <SkeletonRows count={3} />
                ) : notifications.length === 0 ? (
                  <div className="empty-state-box">
                    <p className="empty-state">No notifications yet.</p>
                    <span>
                      New reminders will appear here when care events are created.
                    </span>
                  </div>
                ) : (
                  <div className="notifications-list">
                    {sortedNotifications.map((notification) => (
                      <div
                        key={notification.id}
                        className={`notification-item ${notification.status === "read" ? "read" : "unread"
                          }`}
                      >
                        <div className="notification-main">
                          <div className="notification-top">
                            <span className="notification-type">
                              {notification.type || "Reminder"}
                            </span>
                            <span className={`badge ${notification.status}`}>
                              {notification.status}
                            </span>
                          </div>

                          <p className="notification-message">
                            {(notification.message || "").replace(
                              "Reminder for event: ",
                              ""
                            )}
                          </p>
                        </div>

                        {notification.status !== "read" && (
                          <div className="button-group">
                            <button
                              className="secondary-btn"
                              onClick={() =>
                                markNotificationAsRead(notification.id)
                              }
                            >
                              Mark as Read
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div >
  );
}

export default App;