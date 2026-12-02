const form = document.getElementById("loginForm");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const submitButton = document.getElementById("submit");
const alertBox = document.getElementById("alert");
const revealButton = document.getElementById("reveal");

const params = new URLSearchParams(window.location.search);
if (params.get("expired") === "1") {
  showAlert("Your session expired. Please sign in again.");
}

function showAlert(message) {
  alertBox.textContent = message;
  alertBox.hidden = false;
}

function hideAlert() {
  alertBox.hidden = true;
}

function setLoading(loading) {
  submitButton.disabled = loading;
  submitButton.classList.toggle("loading", loading);
  submitButton.querySelector(".spinner").hidden = !loading;
}

revealButton.addEventListener("click", () => {
  const showing = passwordInput.type === "text";
  passwordInput.type = showing ? "password" : "text";
  revealButton.setAttribute("aria-label", showing ? "Show password" : "Hide password");
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  hideAlert();

  const username = usernameInput.value.trim();
  const password = passwordInput.value;

  if (!username || !password) {
    showAlert("Please enter both username and password.");
    return;
  }

  setLoading(true);
  try {
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ username, password }),
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      showAlert(data.error || "Sign-in failed. Please try again.");
      passwordInput.value = "";
      passwordInput.focus();
      return;
    }

    // Full navigation so the dashboard boots with the session cookie applied.
    window.location.replace("/dashboard");
  } catch (error) {
    showAlert("Cannot reach the server. Check the network connection.");
  } finally {
    setLoading(false);
  }
});

// Small UX touch: focus the empty field on load.
if (!usernameInput.value) usernameInput.focus();
