// 151-3b: script of the server screen. The page keeps no state except the text field.
// The shell pushes the state, and render draws it. Connect is off while the field is empty or a check runs, as on the Mac.
(() => {
  const view = window.chrome && window.chrome.webview;
  if (!view) return;
  const $ = (id) => document.getElementById(id);
  const form = $("form");
  const address = $("address");
  const connect = $("connect");
  const message = $("message");
  const tray = $("tray");
  let checking = false;

  const send = (body) => view.postMessage(body);
  const blocked = () => checking || address.value.trim() === "";
  const renderButton = () => {
    connect.disabled = blocked();
    connect.textContent = checking ? "checking…" : "connect";
  };

  const row = (server) => {
    const li = document.createElement("li");
    const open = document.createElement("button");
    open.type = "button";
    open.className = "open";
    open.textContent = server.label;
    open.title = server.url;
    open.addEventListener("click", () => send({ op: "open", url: server.url }));
    const forget = document.createElement("button");
    forget.type = "button";
    forget.className = "forget";
    forget.textContent = "×";
    forget.setAttribute("aria-label", `Forget ${server.label}`);
    forget.addEventListener("click", () => send({ op: "forget", url: server.url }));
    li.append(open, forget);
    return li;
  };

  const render = (s) => {
    checking = s.checking;
    $("list").hidden = s.servers.length === 0;
    $("servers").replaceChildren(...s.servers.map(row));
    $("prompt").textContent = s.servers.length === 0 ? "server address" : "add a server";
    message.hidden = s.message === null;
    message.textContent = s.message ?? "";
    address.disabled = checking;
    tray.checked = s.closeToTray;
    $("version").textContent = `chalk for Windows ${s.version}`;
    renderButton();
    if (!checking && document.activeElement === document.body) address.focus();
  };

  view.addEventListener("message", (event) => {
    if (event.data && event.data.state) render(event.data.state);
  });
  address.addEventListener("input", renderButton);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!blocked()) send({ op: "connect", address: address.value });
  });
  tray.addEventListener("change", () => send({ op: "closeToTray", on: tray.checked }));
  send({ op: "ready" });
  address.focus();
})();
