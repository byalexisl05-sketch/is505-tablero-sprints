import { useState, useRef, useEffect } from "react";
import Form, { Failure } from "./components/Form.jsx";
import Filters from "./components/FilterButton.jsx";
import Todo from "./components/Todo.jsx";
import { columns, pointsOf, moveTask, sample, withoutSprint, updateItem, workload } from "./board.js";
import { loadWorkspace, saveWorkspace } from "./store.js";

function Summary({ sprint, tasks, backlog, edit }) {
  const total = pointsOf(tasks);
  const done = tasks.filter((task) => task.status === "done");
  const finished = pointsOf(done);
  const percentage = total ? Math.round(finished * 100 / total) : 0;
  const working = tasks.filter((task) => task.status === "doing").length;
  return (
    <section className="summary" aria-label="Progreso del sprint">
      <div className="goal">
        <div className="goal-top">
          <h2>{sprint?.name || "Backlog del producto"}</h2>
          <button onClick={edit}>{sprint ? "Editar sprint" : "Crear sprint"}</button>
        </div>
        <p>{sprint?.goal || "Crea un sprint para comenzar a planificar las historias del backlog."}</p>
      </div>
      <div className="metric">
        <span className="ring" role="img" aria-label={percentage + "% de puntos completados"} style={{ "--pct": percentage + "%" }}><b>{percentage}%</b></span>
        <div><strong>{finished} / {total}</strong>Puntos completados</div>
      </div>
      <div className="stats">
        <div><strong>{done.length} / {tasks.length}</strong>Terminadas</div>
        <div><strong>{working}</strong>En curso</div>
        <div><strong>{backlog}</strong>Backlog</div>
      </div>
    </section>
  );
}

function TeamReport({ planned }) {
  const rows = workload(planned);
  const max = Math.max(1, ...rows.map((row) => row.total));
  return (
    <details className="report">
      <summary>Distribución del trabajo por responsable</summary>
      {!rows.length ? <p>No hay historias planificadas en este sprint.</p> : <>
        <p>Los puntos incluyen todas las historias del sprint. La parte verde corresponde al trabajo terminado.</p>
        <ul>
          {rows.map((row) => (
            <li key={row.owner}>
              <b>{row.owner}</b>
              <span className="scale" aria-hidden="true">
                <span style={{ width: (row.total * 100 / max) + "%" }}>
                  <span style={{ width: (row.done * 100 / (row.total || 1)) + "%" }}/>
                </span>
              </span>
              <span>{row.done} de {row.total} pts</span>
              <span>{row.active} en curso</span>
            </li>
          ))}
        </ul>
      </>}
    </details>
  );
}

function App() {
  const [data, setData] = useState(null);
  const [sprintId, selectSprint] = useState("");
  const [query, setQuery] = useState("");
  const [owner, setOwner] = useState("");
  const [priority, setPriority] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [editor, setEditor] = useState(null);
  const [drag, setDrag] = useState("");
  const [over, setOver] = useState("");
  const [notice, setNotice] = useState("");
  const lock = useRef(false);

  function reset() {
    setQuery("");
    setOwner("");
    setPriority("");
  }

  async function reload() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const current = await loadWorkspace();
      const next = current ?? sample();
      if (current === null) await saveWorkspace(next);
      setData(next);
      selectSprint((id) => next.sprints.some((s) => s.id === id) ? id : next.sprints[0]?.id || "");
      reset();
      setEditor(null);
    } catch {
      setError("No se pudo cargar el tablero. Comprueba la conexión y vuelve a intentarlo.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  useEffect(() => { reload(); }, []);

  async function persist(next, focusId, message) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await saveWorkspace(next);
      setData(next);
      selectSprint(focusId);
      if (editor) reset();
      setEditor(null);
      setNotice(message);
    } catch {
      setError("El cambio no se guardó. El tablero pudo cambiar en otra sesión. Recarga la última versión antes de editar.");
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  if (!data) return (
    <main className="loading">
      <h1>TodoMatic CI/CD Activo</h1>
      {busy && <p role="status">Cargando el tablero…</p>}
      <Failure error={error} reload={reload} />
    </main>
  );

  const { sprints, tasks } = data;
  const sprint = sprints.find((s) => s.id === sprintId);
  const planned = tasks.filter((t) => t.sprintId === sprintId && t.status !== "backlog");
  const backlog = tasks.filter((t) => t.status === "backlog");
  const filterActive = Boolean(query || priority || owner);
  const owners = [...new Set(tasks.map((t) => t.owner).filter(Boolean))].sort();
  const normalized = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const visible = [...backlog, ...planned].filter((task) =>
    (!priority || task.priority === priority) && (!owner || task.owner === owner)
    && normalized(task.title).includes(normalized(query.trim())),
  );

  function editTask(item) {
    setEditor({ kind: "task", item, sprintId });
  }

  function save(item) {
    if (editor.kind === "sprint") {
      persist({ ...data, sprints: updateItem(sprints, item) }, item.id, "Sprint guardado");
    } else {
      persist({ ...data, tasks: updateItem(tasks, item) }, item.sprintId || sprintId, "Historia guardada");
    }
  }

  function remove() {
    const { kind, item } = editor;
    if (kind === "sprint") {
      const next = withoutSprint(data, item.id);
      persist(next, next.sprints[0]?.id || "", "Sprint eliminado");
    } else {
      persist({ ...data, tasks: tasks.filter((t) => t.id !== item.id) }, sprintId, "Historia eliminada");
    }
  }

  function move(id, status) {
    setDrag("");
    setOver("");
    const task = visible.find((t) => t.id === id);
    if (!task || task.status === status || (!sprint && status !== "backlog")) return;
    const updated = moveTask(task, status, sprintId);
    persist({ ...data, tasks: updateItem(tasks, updated) }, sprintId, "Historia movida a " + columns[status]);
  }

  return (
    <>
      <header className="mast">
        <div className="wrap line">
          <div className="brand">
            <svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9"/><path d="m8 16 5 5 11-11"/></svg>
            TodoMatic
          </div>
          <div className="sync">
            <span role="status">{busy ? "Guardando…" : error ? "Sin guardar" : notice || "Al día"}</span>
            <button onClick={reload} disabled={busy} title="Recargar tablero" aria-label="Recargar tablero">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7" /></svg>
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {!editor && <Failure error={error} reload={reload}/>}
        <div className="line title">
          <div><p className="eyebrow">Mi proyecto DevOps</p><h1>Tablero de equipo</h1></div>
          <div className="tools">
            {sprint && <select aria-label="Sprint activo" disabled={busy} value={sprintId} onChange={(e) => { selectSprint(e.target.value); reset(); }}>
              {sprints.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>}
            <button disabled={busy} onClick={() => setEditor({ kind: "sprint", item: {} })}>Nuevo sprint</button>
            <button disabled={busy} className="primary" onClick={() => editTask({ status: "backlog" })}><span aria-hidden="true">＋</span> Nueva historia</button>
          </div>
        </div>
        <Summary sprint={sprint} tasks={planned} backlog={backlog.length} edit={() => !busy && setEditor({ kind: "sprint", item: sprint || {} })}/>
        {sprint && <TeamReport planned={planned} />}
        <div className="line toolbar">
          <Filters {...{ owners, query, setQuery, owner, setOwner, priority, setPriority, reset, active: filterActive }}/>
          <small>{filterActive ? visible.length + " coincidencias" : "Arrastra las historias o cambia su estado"}</small>
        </div>
        <div className="board">
          {Object.entries(columns).map(([status, label]) => {
            const list = visible.filter((t) => t.status === status);
            const blocked = busy || (!sprint && status !== "backlog");
            return (
              <section key={status} className={"lane " + status + (over === status ? " target" : "")}
                aria-label={label}
                onDragOver={(e) => {
                  if (!drag || blocked) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  setOver(status);
                }}
                onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(""); }}
                onDrop={(e) => { if (drag && !blocked) { e.preventDefault(); move(drag, status); } }}
              >
                <div className="line lane-heading">
                  <h2>{label} <span>{list.length}</span></h2>
                  <span>{pointsOf(list)} pts</span>
                </div>
                <ul>
                  {list.map((task) => <Todo key={task.id} task={task} onEdit={editTask} onMove={move} disabled={busy}
                    hasSprint={Boolean(sprint)} onDrag={(id) => { setDrag(id); setOver(""); }} />)}
                </ul>
                {!list.length && <p className="empty">{filterActive ? "Sin coincidencias" : blocked && !sprint ? "Crea un sprint" : "Sin historias"}</p>}
                <button className="add" disabled={blocked} onClick={() => editTask({ status })} aria-label={"Añadir historia en " + label}>＋ Añadir historia</button>
              </section>
            );
          })}
        </div>
        <footer>
          Adaptación de <a href="https://github.com/mdn/todo-react">MDN TodoMatic</a>
          {" · "}<a href="https://github.com/israelgo93/is505-tareas">Código fuente</a>
          {" · "}<a href="./LICENSE">Licencia MPL 2.0</a>
        </footer>
        {editor && <Form {...{ editor, sprints, owners, save, remove, busy, error, reload }} close={() => setEditor(null)} />}
      </main>
    </>
  );
}

export default App;
