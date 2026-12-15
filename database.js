/* NEXUS local database — IndexedDB */
const NexusDB = (() => {
  const DB_NAME = "nexus-personal-os";
  const DB_VERSION = 3;
  let database;

  function open() {
    return new Promise((resolve, reject) => {
      if (database) return resolve(database);
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        ["tasks", "events", "folders", "notes", "files", "sessions", "habits", "habitLogs", "goals", "journal", "schedule", "countdowns", "subtasks", "projects", "milestones", "settings", "achievements", "userProgress", "bookmarks", "knowledgeLinks", "activityLog", "reminders", "backupSnapshots"].forEach(name => {
          if (!db.objectStoreNames.contains(name)) {
            const store = db.createObjectStore(name, { keyPath: "id" });
            if (name === "tasks" || name === "events" || name === "files" || name === "notes") {
              store.createIndex("date", "date", { unique: false });
            }
          }
        });
      };
      request.onsuccess = () => { database = request.result; resolve(database); };
      request.onerror = () => reject(request.error);
    });
  }

  async function store(name, mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(name, mode);
      const objectStore = tx.objectStore(name);
      let request;
      try { request = action(objectStore); }
      catch (error) { reject(error); return; }
      tx.oncomplete = () => resolve(request ? request.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  return {
    async getAll(name) { return store(name, "readonly", s => s.getAll()); },
    async get(name, id) { return store(name, "readonly", s => s.get(id)); },
    async put(name, value) { return store(name, "readwrite", s => s.put(value)); },
    async delete(name, id) { return store(name, "readwrite", s => s.delete(id)); },
    async clear(name) { return store(name, "readwrite", s => s.clear()); },
    async getStoreNames() { const db = await open(); return Array.from(db.objectStoreNames); },
    async count(name) { return store(name, "readonly", s => s.count()); }
  };
})();
