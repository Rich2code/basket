/**
 * Invite-based live sync via PeerJS (no cloud project / login).
 * Host shares a link; guests join while the host keeps Basket open.
 * Each device still caches the list in localStorage.
 */
window.BasketSync = (() => {
  let peer = null;
  let role = null; // 'host' | 'guest' | null
  let roomId = null;
  let conns = new Map();
  let members = new Map();
  let selfInfo = { clientId: null, name: "Friend" };
  let applyingRemote = false;
  let handlers = {
    getItems: () => [],
    onItems: null,
    onMembers: null,
    onStatus: null,
  };

  function status(message, kind = "info") {
    handlers.onStatus?.({ message, kind, roomId, role });
  }

  function emitMembers() {
    handlers.onMembers?.([...members.values()]);
  }

  function inviteUrl(id) {
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("join", id);
    return url.toString();
  }

  function broadcast(payload, exceptPeerId = null) {
    conns.forEach((conn, id) => {
      if (exceptPeerId && id === exceptPeerId) return;
      if (conn.open) {
        try {
          conn.send(payload);
        } catch {
          /* ignore */
        }
      }
    });
  }

  function wireConn(conn) {
    conn.on("data", (msg) => {
      if (!msg || typeof msg !== "object") return;

      if (msg.type === "hello") {
        members.set(msg.clientId, {
          clientId: msg.clientId,
          name: msg.name || "Friend",
          peerId: conn.peer,
        });
        emitMembers();
        if (role === "host") {
          conn.send({
            type: "snapshot",
            items: handlers.getItems() || [],
            members: [...members.values()],
          });
          broadcast({ type: "members", members: [...members.values()] }, conn.peer);
          status(`${members.size} people on this list`);
        }
        return;
      }

      if (msg.type === "snapshot") {
        applyingRemote = true;
        handlers.onItems?.(Array.isArray(msg.items) ? msg.items : []);
        if (Array.isArray(msg.members)) {
          members = new Map(msg.members.map((m) => [m.clientId, m]));
          emitMembers();
        }
        applyingRemote = false;
        return;
      }

      if (msg.type === "members") {
        members = new Map((msg.members || []).map((m) => [m.clientId, m]));
        emitMembers();
        return;
      }

      if (msg.type === "items") {
        applyingRemote = true;
        handlers.onItems?.(Array.isArray(msg.items) ? msg.items : []);
        applyingRemote = false;
        if (role === "host") broadcast(msg, conn.peer);
      }
    });

    conn.on("close", () => {
      conns.delete(conn.peer);
      for (const [cid, m] of [...members.entries()]) {
        if (m.peerId === conn.peer && cid !== selfInfo.clientId) members.delete(cid);
      }
      emitMembers();
      status(conns.size ? `${members.size} people on this list` : "Waiting for friends…");
    });

    conn.on("error", () => {
      status("Connection glitch — try rejoining", "error");
    });
  }

  function ensurePeer() {
    return new Promise((resolve, reject) => {
      if (!window.Peer) {
        reject(new Error("PeerJS failed to load"));
        return;
      }
      if (peer && !peer.destroyed) {
        resolve(peer);
        return;
      }
      peer = new window.Peer({ debug: 0 });
      const timer = setTimeout(() => reject(new Error("Couldn’t start invite room")), 15000);
      peer.on("open", (id) => {
        clearTimeout(timer);
        resolve(peer);
        status(role === "host" ? "Invite link ready" : "Connecting…");
      });
      peer.on("error", (err) => {
        clearTimeout(timer);
        status(err?.message || "Invite error", "error");
        reject(err);
      });
      peer.on("disconnected", () => {
        try {
          peer.reconnect();
        } catch {
          /* ignore */
        }
      });
    });
  }

  async function startHost({ clientId, name }) {
    leave();
    selfInfo = { clientId, name: (name || "Host").trim() || "Host" };
    role = "host";
    members = new Map([
      [clientId, { clientId, name: selfInfo.name, peerId: null }],
    ]);
    const p = await ensurePeer();
    roomId = p.id;
    members.get(clientId).peerId = p.id;
    emitMembers();

    p.on("connection", (conn) => {
      conns.set(conn.peer, conn);
      wireConn(conn);
      status(`${conns.size + 1} people on this list`);
    });

    status("Invite link ready — keep this tab open");
    return { roomId, url: inviteUrl(roomId), role };
  }

  async function joinHost(hostPeerId, { clientId, name }) {
    leave();
    selfInfo = { clientId, name: (name || "Friend").trim() || "Friend" };
    role = "guest";
    roomId = hostPeerId;
    members = new Map([
      [clientId, { clientId, name: selfInfo.name, peerId: null }],
    ]);

    const p = await ensurePeer();
    members.get(clientId).peerId = p.id;
    emitMembers();

    const conn = p.connect(hostPeerId, { reliable: true });
    conns.set(hostPeerId, conn);

    await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Couldn’t reach host — ask them to keep Basket open")),
        15000
      );
      conn.on("open", () => {
        clearTimeout(timer);
        wireConn(conn);
        conn.send({ type: "hello", clientId, name: selfInfo.name });
        resolve();
      });
      conn.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
    });

    status("Joined live list");
    return { roomId, url: inviteUrl(roomId), role };
  }

  function publishItems(items) {
    if (applyingRemote || !role) return;
    broadcast({ type: "items", items, from: selfInfo.clientId });
  }

  function leave() {
    conns.forEach((c) => {
      try {
        c.close();
      } catch {
        /* ignore */
      }
    });
    conns.clear();
    if (peer) {
      try {
        peer.destroy();
      } catch {
        /* ignore */
      }
      peer = null;
    }
    role = null;
    roomId = null;
    members = new Map();
    emitMembers();
  }

  return {
    setHandlers(next) {
      handlers = { ...handlers, ...next };
    },
    startHost,
    joinHost,
    publishItems,
    leave,
    inviteUrl,
    isApplyingRemote: () => applyingRemote,
    getRole: () => role,
    getRoomId: () => roomId,
    isLive: () => !!role,
  };
})();
