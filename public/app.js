async function nx(path, opts = {}) {
  const res = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(opts.headers || {}) },
    ...opts,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || data.error || "Request failed");
  return data;
}

function toast(msg) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3000);
}

document.addEventListener("DOMContentLoaded", () => {
  const accountForm = document.getElementById("account-form");
  if (accountForm) {
    accountForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(accountForm);
      try {
        await nx("/api/v2/account", {
          method: "PATCH",
          body: JSON.stringify({
            displayName: fd.get("displayName"),
            preferences: { locale: fd.get("locale"), compactMode: fd.get("compactMode") === "on" },
          }),
        });
        toast("Account updated");
      } catch (err) {
        toast(err.message);
      }
    });
  }

  const webhookTest = document.getElementById("webhook-test");
  if (webhookTest) {
    webhookTest.addEventListener("click", async () => {
      const url = document.getElementById("webhook-url").value;
      try {
        const r = await nx("/api/v2/webhooks/test", { method: "POST", body: JSON.stringify({ targetUrl: url }) });
        toast(r.message || "Delivery attempted");
        if (r.detail) console.log(r.detail);
      } catch (err) {
        toast(err.message);
      }
    });
  }

  const redeem = document.getElementById("redeem-coupon");
  if (redeem) {
    redeem.addEventListener("click", async () => {
      const code = document.getElementById("coupon-code").value;
      try {
        const r = await nx("/api/v2/billing/redeem", { method: "POST", body: JSON.stringify({ code }) });
        toast("Credits: " + r.creditBalance);
      } catch (err) {
        toast(err.message);
      }
    });
  }

  const searchForm = document.getElementById("search-form");
  if (searchForm) {
    searchForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const q = new FormData(searchForm).get("q");
      const box = document.getElementById("search-results");
      box.innerHTML = "Searching…";
      try {
        const r = await fetch("/api/v2/search?q=" + encodeURIComponent(q), { credentials: "same-origin" });
        const data = await r.json();
        if (!r.ok) {
          box.innerHTML = "<pre>" + esc(data.message || data.error || JSON.stringify(data)) + "</pre>";
          return;
        }
        if (!data.results?.length) {
          box.innerHTML = "<p class='muted'>No matches.</p>";
          return;
        }
        box.innerHTML =
          "<table class='table'><thead><tr><th>Title</th><th>Class</th><th>ID</th></tr></thead><tbody>" +
          data.results
            .map(
              (d) =>
                `<tr><td>${esc(d.title)}</td><td><span class="badge">${esc(d.classification)}</span></td><td><code>${esc(d.id)}</code></td></tr>`
            )
            .join("") +
          "</tbody></table>";
      } catch (err) {
        box.innerHTML = "<p class='alert alert-err'>" + esc(err.message) + "</p>";
      }
    });
  }
});

function esc(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
