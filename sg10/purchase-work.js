(() => {
  const cancelled = new Set(["Cancelado", "Anulado"]);
  const completed = new Set(["Comprado", "Cargado", "Preparado", "Completado", "Entregado"]);
  const scope = () => user && workspace ? workspace + ":" + user.id : "";
  const unit = row => d(row).quantityUnit || "cajas";
  const amountLabel = (row, amount) => (unit(row) === "pales" && window.sg10PalletText
    ? window.sg10PalletText(amount) : qty(amount)) + " " + sgUnitLabel({ quantityUnit: unit(row) }, amount);
  const productName = row => [d(row).product, d(row).variety].filter(Boolean).join(" · ");
  const displayProduct = (row,kind=unit(row)) => kind==="pales"?productName(row).toLocaleUpperCase("es"):kind==="cajas"?productName(row).toLocaleLowerCase("es"):productName(row);
  const orderDate = row => d(row).date;
  const clientName = row => name(d(row).clientId);
  const normalize = value => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const commonPlural = {
    tomates:"tomate", aguacates:"aguacate", mangos:"mango", kiwis:"kiwi", limones:"limon", fresones:"freson",
    melones:"melon", pimientos:"pimiento", brocolis:"brocoli", coliflores:"coliflor",
  };
  const canonical = value => normalize(value).split(" ").map(word =>
    Object.hasOwn(commonPlural,word) ? commonPlural[word] : /[ao]s$/.test(word) ? word.slice(0,-1) : word).join(" ");
  const key = row => JSON.stringify([canonical(d(row).product), normalize(d(row).variety), unit(row)]);
  let purchaseSource;
  let purchasesByOrder = new Map();
  function linked(row) {
    if (purchaseSource !== records.purchases) {
      purchaseSource = records.purchases;
      purchasesByOrder = new Map();
      for (const purchase of purchaseSource) {
        const { orderId, status } = d(purchase);
        if (!orderId || cancelled.has(status)) continue;
        if (!purchasesByOrder.has(orderId)) purchasesByOrder.set(orderId, []);
        purchasesByOrder.get(orderId).push(purchase);
      }
    }
    return purchasesByOrder.get(row.id) || [];
  }
  const remaining = row => {
    if (cancelled.has(d(row).status) || completed.has(d(row).status)) return 0;
    const purchased = linked(row).filter(p => completed.has(d(p).status) && unit(p) === unit(row))
      .reduce((sum, p) => sum + Math.max(0, Number(d(p)[unit(row) === "pales" ? "sgBoughtPallets" : "boxes"]) || 0), 0);
    return Math.max(0, Math.round(((Number(d(row).boxes) || 0) - purchased) * 1000) / 1000);
  };
  let workspaceScope = "";
  let members = new Map();
  let buyers = new Map();
  let buyerByAccount = new Map();
  let assignments = new Map();
  let selected = new Set();
  let loaded = false;
  let loading;
  let assignmentBusy = false;
  let noLoadBusy = false;
  let buyerChecks = null;
  let assignmentQueue = false;
  let todayUnassigned = false;
  let productFilter = "";
  let grouped = true;
  let live;
  let liveApi;
  let refreshTimer;
  let teamError = "";
  const opened = new Set();

  function currentAssignee(id) {
    const uid = assignments.get(id)?.assignee;
    return members.has(uid) || buyers.has(uid) ? uid : null;
  }
  const buyerName = value => {const n=normalize(value);return n==="javi"?"javier":n==="virginia"?"virginis":n;};
  const sharedNames = new Set(["hugo","javier","virginis","ana","jonny"]);
  const buyerKey = uid => buyerByAccount.get(uid) || uid || "";
  const ownBuyer = () => buyerKey(user?.id);
  window.sgIsSanti = () => role !== "owner" && normalize(person(user?.id)) === "santi";
  const person = uid => buyers.get(buyerKey(uid))?.name || members.get(uid)?.name || "Sin asignar";
  const trustedBuyerName = uid => buyerName(buyers.get(buyerKey(uid))?.name || members.get(uid)?.trustedName || "");
  const sameSharedGroup = (a,b) => sharedNames.has(trustedBuyerName(a)) && sharedNames.has(trustedBuyerName(b));
  const ownVisible = uid => !!uid && (buyerKey(uid)===ownBuyer() || sameSharedGroup(user?.id,uid) || (trustedBuyerName(user?.id)!=="" && trustedBuyerName(user?.id)===trustedBuyerName(uid)));
  const kevinDelegation = uid => trustedBuyerName(user?.id)==="kevin" && trustedBuyerName(uid)==="santi";
  const canChooseBuyer = uid => role==="owner" || ownVisible(uid) || kevinDelegation(uid);
  const ownAssignmentTarget = () => { const key=ownBuyer(); const n=trustedBuyerName(user?.id); return [...buyers.values()].find(b=>n && buyerName(b.name)===n)?.id || key; };
  function workVisible(orderId) {
    if (!loaded) return false;
    const key = buyerKey(currentAssignee(orderId));
    if (role !== "owner" || !buyerChecks) return ownVisible(key);
    return [...buyerChecks].some(id=>id===key || (id && sameSharedGroup(id,key)) || (id===ownBuyer() && ownVisible(key)));
  }
  function canSeePendingOrder(orderId){
    if(!loaded)return false;
    const assigned=assignments.get(orderId)?.assignee;
    return !assigned || (!todayUnassigned && ownVisible(assigned));
  }
  window.sg10CanSeePendingOrder=canSeePendingOrder;
  window.sg10PendingAssignmentState=()=>({loaded,error:teamError});
  window.sg10ReloadAssignments=()=>{connect();return load();};
  const canAssignQueue = () => role==="owner" || sharedNames.has(trustedBuyerName(user?.id)) || ["kevin","santi"].includes(trustedBuyerName(user?.id));
  const inAssignmentQueue = () => assignmentQueue && canAssignQueue() && page === "resumenpedidos";
  const needsBuyer = row => !currentAssignee(row.id) && remaining(row) > 0;
  function summaryVisible(row) {
    if (!loaded) return false;
    if (inAssignmentQueue()) return needsBuyer(row);
    return workVisible(row.id) && window.sg10OrderNeedsPriceOrSupplier(row);
  }
  function colour(uid) {
    const index = [...new Set([...members.keys(),...buyers.keys()])].sort().indexOf(uid);
    const hue = Math.round((index * 137.508 + 225) % 360);
    return "hsl(" + hue + " 64% 33%)";
  }
  function badge(uid) {
    return uid ? '<span class="sg-work-person" style="--employee-colour:' + colour(uid) + '">' + esc(person(uid)) + "</span>" :
      '<span class="sg-work-unassigned">Sin asignar</span>';
  }
  const canEdit = id => role === "owner" || !currentAssignee(id) || currentAssignee(id) === user?.id || (buyers.has(currentAssignee(id)) && (ownVisible(currentAssignee(id)) || kevinDelegation(currentAssignee(id))));
  const byName = (a, b) => a.name.localeCompare(b.name, "es") || a.id.localeCompare(b.id);
  const membersSorted = () => [...members.values()].sort(byName);
  const buyersSorted = () => [...buyers.values()].sort(byName);
  const assignmentBuyers = () => buyersSorted().filter(b=>canChooseBuyer(b.id));
  const assigneesSorted = () => [...membersSorted().filter(row => !buyerByAccount.has(row.id)),...buyers.values()].sort(byName);
  const memberOptions = (value, list = assigneesSorted()) => list.map(m =>
    '<option value="' + esc(m.id) + '"' + (m.id === value ? " selected" : "") + ">" + esc(m.name) + "</option>").join("");

  async function allRows(connection, table, columns, order, space) {
    const rows = [];
    for (let start = 0; ; start += 500) {
      const result = await connection.from(table).select(columns).eq("workspace_id", space).order(order).range(start, start + 499);
      if (result.error) throw result.error;
      rows.push(...result.data);
      if (result.data.length < 500) return rows;
    }
  }

  function refreshView() {
    if (page === "micompra") {
      if (!$("content").contains(document.activeElement) || !document.activeElement.matches("input:not([type=checkbox]),select,textarea")) draw();
    } else if (page === "resumenpedidos" || page === "quienpidehoy" || (page === "compras" && window.sg10PurchaseListActive?.()) || page === "inicio") render();
    else if (page === "hoja") decorateOrders();
  }

  function load() {
    const account = scope();
    if (!account) return Promise.resolve();
    if (loading?.account === account) return loading.promise;
    const connection = api, space = workspace;
    const promise = Promise.all([
      allRows(connection, "sg_members", "user_id,role", "user_id", space),
      allRows(connection, "sg10_staff_names", "user_id,display_name", "user_id", space),
      allRows(connection, "sg10_purchase_assignments", "order_id,assignee,revision", "order_id", space),
      allRows(connection, "sg10_buyers", "id,display_name,employee_id", "id", space),
    ]).then(([staff, names, assigned, directory]) => {
      if (scope() !== account) return;
      const displayNames = new Map(names.map(row => [row.user_id, row.display_name]));
      members = new Map(staff.map((row) => [row.user_id, {
        id: row.user_id,
        trustedName: displayNames.get(row.user_id) || "",
        name: displayNames.get(row.user_id) || (row.user_id === user.id && String(user.user_metadata?.full_name || user.user_metadata?.username || "").trim()) || (row.role === "owner" ? "Administrador" : "Empleado " + row.user_id.slice(0, 6)),
      }]));
      buyers = new Map(directory.map(row => [row.id,{id:row.id,name:row.display_name,employeeId:row.employee_id}]));
      buyerByAccount = new Map(directory.filter(row => row.employee_id).map(row => [row.employee_id,row.id]));
      if (buyerChecks) buyerChecks = new Set([...buyerChecks].map(buyerKey));
      assignments = new Map(assigned.map(row => [row.order_id, row]));
      loaded = true;
      teamError = "";
    }).catch(error => {
      if (scope() === account) {
        // Preserve the last verified assignments on a transient refresh failure.
        teamError = err(error);
      }
    }).finally(() => {
      if (loading?.promise === promise) loading = null;
      if (scope() === account) refreshView();
    });
    loading = { account, promise };
    return promise;
  }

  function connect() {
    const account = scope();
    if (account === workspaceScope) return;
    holdSelection=null;
    if (live) liveApi.removeChannel(live);
    clearTimeout(refreshTimer);
    live = null;
    workspaceScope = account;
    members.clear();
    buyers.clear();
    buyerByAccount.clear();
    buyerChecks = null;
    assignmentQueue = false;
    todayUnassigned = false;
    assignments.clear();
    selected.clear();
    opened.clear();
    productFilter = "";
    grouped = true;
    loaded = false;
    teamError = "";
    if (!account) return;
    liveApi = api;
    live = api.channel("sg-purchase-work-" + crypto.randomUUID());
    for (const table of ["sg10_purchase_assignments", "sg10_staff_names", "sg10_buyers"]) {
      live.on("postgres_changes", { event: "*", schema: "public", table, filter: "workspace_id=eq." + workspace }, schedule);
    }
    live.subscribe((state) => { if (state === "SUBSCRIBED" && scope() === account) load(); });
    load();
  }
  function schedule() {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(load, 140);
  }
  setInterval(connect, 700);
  window.addEventListener("online", load);
  setInterval(()=>{if(scope()&&(!loaded||teamError))void load();},12000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && scope()) load();
  });

  async function assign(ids, target) {
    if (assignmentBusy) throw Error("Hay un cambio de asignación en curso.");
    if (!loaded) throw Error("La lista de empleados aún no está sincronizada.");
    if(target && !canChooseBuyer(target)) throw Error("Solo puedes asignar a tus compradores autorizados.");
    if(ids.some(id=>!canEdit(id))) throw Error("Hay pedidos de otros compradores.");
    const account = scope();
    assignmentBusy = true;
    try {
      const changes = [...new Set(ids)].map(id => ({ id, revision: assignments.get(id)?.revision || 0 }));
      if (!changes.length) throw Error("Selecciona mercancía primero.");
      const result = await api.rpc("sg10_change_purchase_assignments", { space: workspace, changes, target });
      if (result.error) throw result.error;
      if (scope() !== account) return null;
      for (const { id } of changes) selected.delete(id);
      return result.data;
    } finally {
      assignmentBusy = false;
      if (scope() === account) {
        if (loading?.account === account) await loading.promise;
        await load();
      }
    }
  }

  function actions(root, ids) {
    const bar = document.createElement("div");
    bar.className = "sg-work-actions actions";
    const summary = page === "resumenpedidos";
    if (summary) bar.classList.add("sg-work-actions-grid");
    bar.innerHTML = '<label class="sg-work-select"><input type="checkbox" data-all> Seleccionar todo</label>'
      + (!summary ? '<button type="button" class="secondary" data-self>Asignarme</button>' : "")
      + (summary || role === "owner" ? '<select aria-label="' + (summary ? 'Comprador' : 'Empleado responsable') + '" data-employee>'
        + (summary ? '<option value="">Elegir comprador</option>' : '') + memberOptions(summary ? '' : ownAssignmentTarget(), summary ? assignmentBuyers() : assigneesSorted().filter(b=>canChooseBuyer(b.id)))
        + '</select><button type="button" class="secondary" data-assign>Asignar</button>' : "")
      + (!summary || role === "owner" ? '<button type="button" class="secondary" data-release>Retirar asignación</button>' : "")
      + '<span data-count role="status"></span>';
    root.append(bar);
    const all = bar.querySelector("[data-all]");
    const controls = [...bar.querySelectorAll("button,select")];
    const buyer = bar.querySelector("[data-employee]");
    const assignButton = bar.querySelector("[data-assign]");
    const activeIds = () => [...new Set(ids())];
    function update() {
      const possible = activeIds();
      const count = possible.filter(id => selected.has(id)).length;
      all.checked = count > 0 && count === possible.length;
      all.indeterminate = count > 0 && !all.checked;
      all.disabled = !loaded || !possible.length;
      controls.forEach(button => { button.disabled = !loaded || !count; });
      if (assignButton && !buyer.value) assignButton.disabled = true;
      if (summary) for (const control of controls) control.hidden = count === 0;
      bar.querySelector("[data-count]").textContent = count ? count + " seleccionadas" : "";
    }
    const checks = [...root.querySelectorAll("[data-work-check]")];
    all.onchange = () => {
      for (const id of activeIds()) all.checked ? selected.add(id) : selected.delete(id);
      for (const input of checks) input.checked = selected.has(input.dataset.workCheck);
      update();
    };
    for (const input of checks) {
      input.onchange = () => {
        input.checked ? selected.add(input.dataset.workCheck) : selected.delete(input.dataset.workCheck);
        update();
      };
    }
    const run = async target => {
      try {
        const result = await assign(activeIds().filter(id => selected.has(id)), target);
        if (result != null) toast(result ? result + (target ? " asignadas." : " liberadas.") : "La selección ya tenía ese estado.");
      } catch (error) { toast(err(error)); }
    };
    const self = bar.querySelector("[data-self]"), release = bar.querySelector("[data-release]");
    if (self) self.onclick = () => run(ownAssignmentTarget());
    if (release) release.onclick = () => run(null);
    if (assignButton) {
      buyer.onchange = update;
      assignButton.onclick = () => { if (buyer.value) run(buyer.value); };
    }
    update();
  }

  function check(row) {
    return '<input type="checkbox" data-work-check="' + esc(row.id) + '" aria-label="Seleccionar '
      + esc(productName(row) + " · " + clientName(row)) + '"' + (selected.has(row.id) ? " checked" : "")
      + (!loaded || !canEdit(row.id) || (!remaining(row) && !currentAssignee(row.id)) ? " disabled" : "") + ">";
  }
  function matchesProduct(row, text) {
    const term = normalize(text);
    if (!term) return true;
    if (normalize(productName(row)).includes(term)) return true;
    const words = canonical(productName(row)).split(" ");
    return canonical(term).split(" ").every(word => words.includes(word));
  }
  const ordersOn = (day, client = "") => records.orders.filter(row => orderDate(row) === day
    && (!client || d(row).clientId === client) && !cancelled.has(d(row).status));
  function listRows(day, assignee = "", filter = "") {
    return ordersOn(day).filter(row => remaining(row) > 0 && matchesProduct(row, filter)
      && (assignee ? buyerKey(currentAssignee(row.id)) === buyerKey(assignee) && (role === "owner" || workVisible(row.id))
        : workVisible(row.id)))
      .sort((a, b) => sgCompareMerchandise(d(a),d(b)) || clientName(a).localeCompare(clientName(b), "es"));
  }
  function groupsFor(rows) {
    const groups = new Map();
    for (const row of rows) {
      const groupKey = key(row);
      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push(row);
    }
    return groups;
  }
  const groupTotal = rows => Math.round(rows.reduce((total, row) => total + remaining(row), 0) * 1000) / 1000;
  const groupMemberIds = rows => [...new Set(rows.map(row => buyerKey(currentAssignee(row.id))))];
  function show(day, filter = "", onlyMine = false) {
    productFilter = filter;
    if (onlyMine && role === "owner") buyerChecks = new Set([ownBuyer()]);
    if (day) sgNavDate = day;
    go("micompra");
  }
  window.sg10OpenMyPurchaseList=()=>show(sgClientDate(), "", true);
  function configureNames() {
    const dialog = document.createElement("dialog");
    dialog.className = "sg-work-team";
    dialog.innerHTML = '<h2>Nombres de empleados</h2><form><label>Empleado<select name="employee">'
      + memberOptions(user.id,membersSorted()) + '</select></label><label>Nombre visible<input name="displayName" required maxlength="60"></label>'
      + '<div class="actions"><button class="primary" type="submit">Guardar nombre</button><button type="button" data-close>Cerrar</button>'
      + '</div><p role="status"></p></form>';
    const form = dialog.querySelector("form");
    form.elements.employee.onchange = () => { form.elements.displayName.value = person(form.elements.employee.value); };
    form.elements.employee.onchange();
    form.querySelector('[data-close]').onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    const account = scope();
    form.onsubmit = async event => {
      event.preventDefault();
      if (scope() !== account) return dialog.close();
      const value = form.elements.displayName.value.trim();
      if (!value) return;
      event.submitter.disabled = true;
      try {
        const result = await api.from("sg10_staff_names").upsert({
          workspace_id: workspace, user_id: form.elements.employee.value, display_name: value,
        });
        if (result.error) throw result.error;
        await load();
        form.querySelector("[role=status]").textContent = "Nombre guardado.";
      } catch (error) { form.querySelector("[role=status]").textContent = err(error); }
      finally { event.submitter.disabled = false; }
    };
    document.body.append(dialog);
    dialog.showModal();
  }

  function manageBuyers() {
    if (role !== "owner" || user?.is_anonymous) return;
    if (!loaded) return toast("Espera a que se sincronicen los compradores.");
    const account = scope();
    const dialog = document.createElement("dialog");
    dialog.className = "sg-work-team";
    dialog.innerHTML = '<h2>Gestionar compradores</h2><form><label>Comprador<select name="buyer"></select></label>'
      + '<label>Nombre<input name="name" required maxlength="60"></label>'
      + '<label>Cuenta del empleado<select name="accountLink"></select></label><p class="muted">Comprueba el identificador de empleado que aparece en Ajustes del dispositivo antes de vincular una cuenta.</p>'
      + '<div class="actions"><button type="submit" class="primary">Guardar comprador</button>'
      + '<button type="button" data-close>Cerrar</button></div><p role="status"></p></form>';
    const form = dialog.querySelector("form");
    const {buyer,name,accountLink} = form.elements;
    const status = form.querySelector("[role=status]");
    function options(value = "") {
      buyer.innerHTML = '<option value="">Añadir comprador</option>' + memberOptions(value,buyersSorted());
      buyer.value = value;
      const entry = buyers.get(value);
      name.value = entry?.name || "";
      const candidates = membersSorted().filter(member =>
        !buyerByAccount.has(member.id) || buyerByAccount.get(member.id) === value);
      accountLink.innerHTML = '<option value="">Sin cuenta vinculada</option>' + memberOptions(entry?.employeeId,candidates.map(m=>({...m,name:m.name+" · "+m.id.slice(0,12)})));
      accountLink.value = entry?.employeeId || "";
    }
    options();
    buyer.onchange = () => options(buyer.value);
    form.querySelector("[data-close]").onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    form.onsubmit = async event => {
      event.preventDefault();
      if (scope() !== account || role !== "owner" || user?.is_anonymous) return dialog.close();
      const displayName = name.value.trim(), id = buyer.value;
      const payload = {display_name:displayName,employee_id:accountLink.value || null};
      if (!displayName) return;
      event.submitter.disabled = true;
      try {
        const table = api.from("sg10_buyers");
        const response = id
          ? await table.update(payload).eq("workspace_id",workspace).eq("id",id).select("id").single()
          : await table.insert({workspace_id:workspace,...payload}).select("id").single();
        if (response.error) throw response.error;
        if (loading?.account === account) await loading.promise;
        await load();
        if (scope() !== account || !dialog.open) return;
        options(response.data.id);
        status.textContent = "Comprador guardado.";
      } catch (error) {
        status.textContent = error.code === "23505" ? "El nombre o la cuenta ya están vinculados a otro comprador." : err(error);
      } finally { event.submitter.disabled = false; }
    };
    document.body.append(dialog);
    dialog.showModal();
  }

  function createEmployeePin() {
    if (role !== "owner" || !scope() || user.is_anonymous) return;
    const account = scope();
    const dialog = document.createElement("dialog");
    dialog.className = "sg-work-team";
    dialog.innerHTML = '<h2>Añadir empleado con PIN</h2><form><label>Nombre<input name="name" required maxlength="60"></label>'
      + '<div class="actions"><button class="primary" type="submit">Crear PIN</button><button type="button">Cerrar</button></div>'
      + '<p role="status" aria-live="polite"></p></form>';
    const form = dialog.querySelector("form");
    const status = form.querySelector("[role=status]");
    form.querySelector('button[type="button"]').onclick = () => dialog.close();
    dialog.onclose = () => dialog.remove();
    form.onsubmit = async event => {
      event.preventDefault();
      const name = form.elements.name.value.trim();
      if (account !== scope() || !name) return;
      event.submitter.disabled = true;
      try {
        const result = await api.functions.invoke("sg10-employee-pin", { body: { action: "create", workspace, name } });
        if (result.error) {
          const detail = await result.error.context?.json?.().catch(() => null);
          throw Error(detail?.error || result.error.message);
        }
        if (!result.data?.ok || !/^\d{10}$/.test(result.data.pin)) throw Error("No se pudo confirmar la creación del PIN.");
        if (account !== scope() || !dialog.open) return;
        status.textContent = "PIN de " + name + " · " + result.data.pin + ". Cópialo y compártelo en privado con el empleado. Se muestra una vez.";
        form.elements.name.readOnly = true;
        await load();
      } catch (error) {
        status.textContent = err(error);
        event.submitter.disabled = false;
      }
    };
    document.body.append(dialog);
    dialog.showModal();
  }

  async function reissueEmployeePin() {
    if(role!=="owner"||!scope()||user.is_anonymous)return;
    const account=scope(), space=workspace, connection=api;
    const dialog=document.createElement("dialog");dialog.className="sg-work-team";
    dialog.innerHTML='<h2>Nuevo PIN · cambiar de dispositivo</h2><form><label>Empleado existente<select name="employee" required><option value="">Cargando empleados…</option></select></label><p>El nuevo PIN sustituye al anterior. Conserva la misma cuenta, permisos y compras. No cierra las sesiones ya abiertas.</p><div class="actions"><button type="submit" class="primary" disabled>Generar nuevo PIN</button><button type="button" data-close>Cerrar</button></div><p role="status" aria-live="polite"></p><div data-share hidden><label>Nuevo PIN<input name="pin" readonly></label><button type="button" data-copy>Copiar PIN</button><button type="button" data-link>Copiar enlace APK</button><button type="button" data-whatsapp>Compartir por WhatsApp</button><p class="muted">Si la tablet no tiene WhatsApp, abre el enlace en Chrome y escribe el PIN.</p></div></form>';
    const form=dialog.querySelector("form"),status=form.querySelector("[role=status]"),select=form.elements.employee,submit=form.querySelector('[type=submit]');
    const apk="https://github.com/SG-corredores/sg-corredores-app/releases/latest/download/SG-Corredores.apk";
    const copy=async value=>{try{await navigator.clipboard.writeText(value);status.textContent="Copiado.";}catch{status.textContent="Mantén pulsado el texto para copiarlo.";if(value===form.elements.pin.value)form.elements.pin.select();else {const field=document.createElement("input");field.readOnly=true;field.value=value;form.querySelector("[data-share]").append(field);field.select();}}};
    form.querySelector("[data-close]").onclick=()=>dialog.close();
    dialog.onclose=()=>dialog.remove();
    form.querySelector("[data-copy]").onclick=()=>copy(form.elements.pin.value);
    form.querySelector("[data-link]").onclick=()=>copy(apk);
    form.querySelector("[data-whatsapp]").onclick=()=>window.open("https://wa.me/?text="+encodeURIComponent("SG Corredores\nDescarga la APK: "+apk+"\nNuevo PIN personal: "+form.elements.pin.value+"\nNo compartas este PIN."),"_blank","noopener");
    const request=async body=>{const r=await connection.functions.invoke("sg10-employee-pin",{body:{workspace:space,...body}});if(r.error){const detail=await r.error.context?.json?.().catch(()=>null);throw Error(detail?.error||r.error.message);}if(!r.data?.ok)throw Error("No se pudo completar la operación.");return r.data;};
    form.onsubmit=async e=>{e.preventDefault();if(account!==scope()||!select.value||submit.disabled)return;submit.disabled=true;select.disabled=true;try{const data=await request({action:"reissue",employee_id:select.value});if(!/^\d{10}$/.test(data.pin))throw Error("No se ha recibido un PIN válido.");if(account!==scope()||!dialog.open)return;form.elements.pin.value=data.pin;form.querySelector("[data-share]").hidden=false;status.textContent="Nuevo PIN generado. El anterior ya no permite iniciar sesión.";}catch(error){status.textContent=err(error);submit.disabled=false;select.disabled=false;}};
    document.body.append(dialog);dialog.showModal();
    try{const data=await request({action:"list_existing"});if(account!==scope()||!dialog.open)return;select.innerHTML='<option value="">Seleccionar empleado</option>'+data.employees.map(m=>'<option value="'+esc(m.employee_id)+'">'+esc(m.display_name)+'</option>').join("");submit.disabled=!data.employees.length;if(!data.employees.length)status.textContent="No hay empleados con PIN individual.";}catch(error){status.textContent=err(error);}
  }

  function buyerFilter() {
    const panel = document.createElement("fieldset");
    panel.className = "sg-work-buyer-filter";
    const legend = '<legend>Ver pedidos de</legend>';
    if (!loaded) {
      panel.innerHTML = legend + '<p role="status">' + esc(teamError || "Cargando compradores…") + '</p>';
      if (teamError) {
        const retry = document.createElement("button");
        retry.type = "button";
        retry.textContent = "Reintentar";
        retry.onclick = load;
        panel.append(retry);
      }
      return panel;
    }
    const self = ownBuyer();
    const own = {id:self,name:(/^(virginia|virginis)$/i.test(person(self))?"Virginis":/^javi$/i.test(person(self))?"Javier":person(self))+" (yo)"};
    const allowedNames = new Map([["ana","Ana"],["virginis","Virginis"],["virginia","Virginis"],["jonny","Jonny"],["javi","Javier"],["javier","Javier"],["hugo","Hugo"],["kevin","Kevin"],["santi","Santi"]]);
    const labelFor = row => allowedNames.get(normalize(row.name));
    const seen = new Set([labelFor({name:person(self)})].filter(Boolean));
    const others = [];
    for (const row of [...buyersSorted(), ...membersSorted().filter(m => !buyerByAccount.has(m.id))]) {
      const label = labelFor(row);
      if (!label || row.id === self || seen.has(label)) continue;
      seen.add(label);
      others.push({...row,name:label});
    }
    others.sort(byName);
    const owner = role === "owner";
    const entries = owner ? [own,...others,{id:"",name:"Sin asignar"}] : [own,...others.filter(b=>ownVisible(b.id))];
    panel.innerHTML = legend + entries.map(({id,name}) =>
      '<label><input type="checkbox" data-buyer-view value="' + esc(id) + '"'
      + ((buyerChecks ? buyerChecks.has(id) || [...buyerChecks].some(k=>k && sameSharedGroup(k,id)) : ownVisible(id)) || !owner ? " checked" : "")
      + (owner ? "" : " disabled") + '>' + esc(name) + '</label>').join("");
    if (owner) panel.onchange = ({target}) => {
      if (!target.matches("[data-buyer-view]")) return;
      buyerChecks ??= new Set([self]);
      const group = sharedNames.has(trustedBuyerName(target.value)) ? entries.filter(e=>sharedNames.has(trustedBuyerName(e.id))).map(e=>e.id) : [target.value];
      for(const id of group) {if(target.checked) buyerChecks.add(id); else buyerChecks.delete(id);}
      render();
      $('content').querySelector('[data-buyer-view][value="'+CSS.escape(target.value)+'"]')?.focus({preventScroll:true});
    };
    return panel;
  }

  function draw() {
    const content = $("content");
    const day = sgClientDate();
    const rows = listRows(day, "", productFilter);
    const line = row => '<div class="sg-work-line pending"><label class="sg-work-select">' + check(row)
      + '<span data-sg-photo-product="'+esc(d(row).product||"")+'" data-sg-photo-variety="'+esc(d(row).variety||"")+'"><b>' + esc(clientName(row)) + "</b> · " + esc(displayProduct(row)) + " · " + esc(amountLabel(row, remaining(row))) + "</span></label>"
      + badge(currentAssignee(row.id)) + (canEdit(row.id) && loaded ? '<button type="button" data-confirm-buy="' + esc(row.id)
        + '">Comprar</button>' : "") + "</div>";
    content.innerHTML = '<section class="card sg-work-list"><h2>Listas de compra</h2><div class="actions sg-work-toolbar">'
      + '<label>Fecha<input type="date" id="sgWorkDate" value="' + esc(day) + '"></label>'
      + '<label>Producto<input id="sgWorkFilter" type="search" value="' + esc(productFilter) + '"></label>'
      + '</div><div class="actions"><button type="button" id="sgWorkGroup">' + (grouped ? "Ver por cliente y línea" : "Agrupar productos")
      + '</button><button type="button" id="sgWorkPrint">Imprimir / PDF</button><button type="button" id="sgWorkPrintBuyer">Imprimir por comprador</button>'
      + (role === "owner" && loaded ? '<button type="button" id="sgWorkNames">Nombres de empleados</button>' : "")
      + "</div>"
      + (rows.length ? (grouped ? [...groupsFor(rows)].map(([groupKey, lines]) =>
        '<details class="sg-work-group pending" data-group="' + esc(groupKey) + '"' + (opened.has(groupKey) ? " open" : "") + '><summary data-sg-photo-product="'+esc(d(lines[0]).product||"")+'" data-sg-photo-variety="'+esc(d(lines[0]).variety||"")+'">'
        + esc(displayProduct(lines[0])) + " · " + esc(amountLabel(lines[0], groupTotal(lines))) + ' <span class="sg-work-badges">'
        + groupMemberIds(lines).map(badge).join("") + "</span></summary>" + lines.map(line).join("") + "</details>").join("") : rows.map(line).join(""))
        : loaded ? "<p>No hay mercancía pendiente para esta selección.</p>" : "") + "</section>";
    const panel = content.firstElementChild;
    $("sgWorkDate").onchange = event => { if (event.target.value) { sgNavDate = event.target.value; draw(); } };
    $("sgWorkFilter").onchange = event => { productFilter = event.target.value; draw(); };
    $("sgWorkFilter").onkeydown = event => { if (event.key === "Enter") { event.preventDefault(); event.target.blur(); } };
    $("sgWorkGroup").onclick = () => { grouped = !grouped; draw(); };
    $("sgWorkPrint").onclick = () => printList(day, "", productFilter, grouped);
    $("sgWorkPrintBuyer").onclick = () => choosePrintBuyer(day);
    if ($("sgWorkNames")) $("sgWorkNames").onclick = () => configureNames();
    for (const details of panel.querySelectorAll("details")) details.ontoggle = () => {
      if (!details.isConnected) return;
      details.open ? opened.add(details.dataset.group) : opened.delete(details.dataset.group);
    };
    for (const button of panel.querySelectorAll("[data-confirm-buy]")) button.onclick = () => window.sg10OpenPurchaseForm?.(button.dataset.confirmBuy, "pSupplier", true);
    const header = document.createElement("div");
    panel.querySelector(".sg-work-toolbar").after(header);
    actions(panel, () => rows.filter(row => canEdit(row.id)).map(row => row.id));
    header.append(buyerFilter(),panel.querySelector(".sg-work-actions"));
  }

  function decorateSummaryAssignments(sheet, table, heading) {
    if (!heading.querySelector(".sg-work-heading")) {
      const th = document.createElement("th");
      th.textContent = "Comprador";
      th.className = "sg-work-heading";
      heading.prepend(th);
    }
    table.classList.add("sg-work-orders");
    const ids = [];
    for (const tr of table.querySelectorAll("[data-order-id]")) {
      const id = tr.dataset.orderId;
      const row = get("orders", id);
      if (!row) continue;
      const td = tr.querySelector(".sg-work-order-cell") || tr.insertCell(0);
      td.className = "sg-work-order-cell";
      td.innerHTML = check(row) + badge(currentAssignee(id));
      if ((remaining(row) || currentAssignee(id)) && canEdit(id)) ids.push(id);
    }
    sheet.querySelector(".sg-work-actions")?.remove();
    if (ids.length) {
      actions(sheet, () => ids);
      table.before(sheet.querySelector(".sg-work-actions"));
    }
  }

  function decorateAssignmentQueue(sheet) {
    sheet.querySelector(".sg-work-assign-queue")?.remove();
    if (!canAssignQueue()) return;
    const toolbar = document.createElement("div");
    toolbar.className = "sg-work-assign-queue actions";
    const button = document.createElement("button");
    const open = inAssignmentQueue();
    const count = loaded ? ordersOn(sgClientDate()).filter(needsBuyer).length : null;
    button.type = "button";
    button.className = open ? "secondary" : "primary";
    button.textContent = open ? "Volver a mi vista" : "Asignar comprador" + (count === null ? "" : " · " + count + " sin asignar");
    button.disabled = !loaded;
    button.onclick = () => {
      assignmentQueue = !open;
      render();
      $("dailySheet")?.querySelector(".sg-work-assign-queue button")?.focus({preventScroll:true});
    };
    toolbar.append(button);
    if (open && count) {
      const instructions = document.createElement("span");
      instructions.className = "muted";
      instructions.textContent = "Marca las líneas y elige un comprador.";
      toolbar.append(instructions);
    }
    sheet.querySelector("h2").after(toolbar);
  }

  // Keep selection when periodic synchronization redraws the same client's sheet.
  let holdSelection=null;
  let heldOrderClick=null;
  document.addEventListener("pointerdown",()=>{heldOrderClick=null;},true);
  document.addEventListener("click",e=>{if(heldOrderClick&&Date.now()<heldOrderClick.until&&e.target.closest("[data-order-id]")?.dataset.orderId===heldOrderClick.id){heldOrderClick=null;e.preventDefault();e.stopImmediatePropagation();}},true);
  const noLoad = row => d(row).sgNoCarga === true && d(row).status === "Cancelado";
  const canNoLoad = row => !!row && !cancelled.has(d(row).status) && !completed.has(d(row).status) && !linked(row).length;
  // Part of the order is bought and the rest will not be sent: the order is
  // reduced to what was bought, so every pending list, load and print agrees.
  const boughtOf = row => linked(row).reduce((sum,p)=>{
    const amount=Number(d(p)[unit(row)==="pales"?"sgBoughtPallets":"boxes"]);
    return unit(p)===unit(row)&&amount>0?sum+amount:NaN;
  },0);
  const restOf = row => {
    if(!row||cancelled.has(d(row).status)||completed.has(d(row).status))return 0;
    const bought=Math.round(boughtOf(row)*1000)/1000,left=Math.round((Number(d(row).boxes)-bought)*1000)/1000;
    return bought>0&&left>0?left:0;
  };
  async function dropRest(ids) {
    if(noLoadBusy||assignmentBusy||!loaded)return 0;
    const account=scope(),lines=ids.map(id=>get("orders",id));
    if(!lines.length||lines.some(row=>!restOf(row)||!canEdit(row.id)))throw Error("Solo se puede quitar el resto de pedidos con una parte ya comprada.");
    const before=new Map(lines.map(row=>[row.id,restOf(row)]));
    const text=lines.map(row=>productName(row)+": "+amountLabel(row,restOf(row))).join(", ");
    noLoadBusy=true;
    let done=0;
    try{
      if(!await window.sgAsk("¿No echar el resto? "+text+". El pedido se queda en lo ya comprado.","No echar"))return 0;
      await sync(true);
      for(const {id} of lines){
        if(scope()!==account)throw Error("La sesión ha cambiado.");
        const row=get("orders",id);
        if(!row||!canEdit(id)||restOf(row)!==before.get(id))throw Error("El pedido cambió. Revisa lo que falta.");
        await save("orders",{...d(row),boxes:Math.round(boughtOf(row)*1000)/1000},id,row.updated_at);done++;
      }
      return done;
    }catch(error){throw Error(done?done+" artículos actualizados. "+err(error):err(error));}
    finally{noLoadBusy=false;}
  }
  window.sg10RestToDrop=id=>{const row=get("orders",id);return loaded&&row&&canEdit(id)?restOf(row):0;};
  window.sg10DropRest=id=>dropRest([id]);
  function askNoLoadReason(lines, editing=false) {
    return new Promise(resolve=>{
      const dialog=document.createElement("dialog");
      dialog.style.cssText="width:min(92vw,460px);max-width:92vw;border:1px solid #b99a60;border-radius:12px;padding:14px;color:#183b27;background:#fffdf7";
      dialog.innerHTML='<form><h3>Motivo: No se carga</h3><p data-info></p><label>Observaciones para el cliente (opcional)<textarea rows="3" maxlength="250" placeholder="Ej. Sin mercancía de calidad" style="width:100%;box-sizing:border-box;font-size:16px"></textarea></label><div class="actions"><button type="submit" class="primary">Guardar</button><button type="button" data-cancel>Cancelar</button></div></form>';
      dialog.querySelector("[data-info]").textContent=lines.length===1?productName(lines[0]):lines.length+" artículos · mismo motivo para todos";
      const field=dialog.querySelector("textarea");
      if(editing&&lines.every(row=>d(row).sgNoCargaReason===d(lines[0]).sgNoCargaReason))field.value=d(lines[0]).sgNoCargaReason||"";
      document.body.append(dialog);
      let result=null;
      dialog.querySelector("form").onsubmit=e=>{e.preventDefault();result=field.value.trim();dialog.close();};
      dialog.querySelector("[data-cancel]").onclick=()=>dialog.close();
      dialog.addEventListener("close",()=>{dialog.remove();resolve(result);},{once:true});
      dialog.showModal();
    });
  }
  async function changeNoLoad(ids, restore, editing=false) {
    if(noLoadBusy||assignmentBusy||!loaded)return false;
    const account=scope(), lines=ids.map(id=>get("orders",id));
    if(!lines.length||lines.some(row=>!row||!canEdit(row.id)||((restore||editing)?!noLoad(row):!canNoLoad(row))))throw Error("Revisa la selección: hay compras registradas o artículos no autorizados.");
    noLoadBusy=true;
    let done=0;
    try{
      const reason=restore?(confirm("¿Reactivar "+lines.length+" artículos?")?"":null):await askNoLoadReason(lines,editing);
      if(reason===null)return false;
      for(const row of lines){
        if(scope()!==account)throw Error("La sesión ha cambiado.");
        const current=get("orders",row.id);
        if(!current||current.updated_at!==row.updated_at||!canEdit(row.id)||((restore||editing)?!noLoad(current):!canNoLoad(current)))throw Error("El pedido cambió. Revisa la selección.");
        const x=d(current);
        const patch=restore?{status:x.sgPreviousLoadStatus||"Pendiente",sgNoCarga:false,sgPreviousLoadStatus:null,sgNoCargaReason:null}:editing?{sgNoCargaReason:reason}:{status:"Cancelado",sgNoCarga:true,sgPreviousLoadStatus:x.status||"Pendiente",sgNoCargaReason:reason};
        await save("orders",{...x,...patch},row.id,row.updated_at);done++;
      }
      return true;
    }catch(error){throw Error(done?done+" artículos actualizados. "+err(error):err(error));}
    finally{noLoadBusy=false;}
  }
  function enableLongSelection(sheet,table) {
    const context=scope()+"|"+page+"|"+sgClientDate()+"|"+($("dailyClient")?.value||"");
    if(!holdSelection||holdSelection.context!==context)holdSelection={context,chosen:new Set(),active:false};
    const selection=holdSelection,chosen=selection.chosen;
    if(table.dataset.sgLongSelection){table.sgRefreshSelection?.();return;}
    table.dataset.sgLongSelection="1";
    let timer,start;
    document.getElementById("sg-buyer-selection-dock")?.remove();
    const bar=document.createElement("div");
    bar.id="sg-buyer-selection-dock";
    bar.className="sg-long-selection";
    bar.style.cssText="position:fixed;left:8px;right:8px;bottom:80px;z-index:1100;padding:8px;background:#fffdf7;color:#183b27;border:2px solid #26804c;border-radius:10px;display:none;flex-wrap:wrap;gap:5px;align-items:center;box-shadow:0 4px 18px #092c2040;max-height:42dvh;overflow:auto";
    bar.innerHTML='<strong data-total role="status"></strong><button type="button" class="primary" data-mine>Asignarme</button><select aria-label="Comprador" data-target><option value="">Elegir comprador…</option></select><button type="button" data-assign>Asignar comprador</button><button type="button" data-clear>Retirar asignación</button><button type="button" data-no-load class="danger">No se carga</button><button type="button" data-drop-rest class="danger">No echar el resto</button><button type="button" data-edit-load-reason>Editar motivo</button><button type="button" data-restore-load>Reactivar pedido</button><button type="button" data-delete-orders class="danger">Eliminar</button><button type="button" data-cancel>Cancelar</button>';
    document.body.append(bar);
    const target=bar.querySelector("[data-target]"),assignButton=bar.querySelector("[data-assign]");
    const launch=document.createElement("button");launch.type="button";launch.className="secondary";launch.textContent="✓ Seleccionar productos";launch.style.cssText="margin:5px 0;width:100%;min-height:40px";table.before(launch);launch.onclick=()=>{selection.active=true;paint();};
    const eligible=tr=>{const id=tr?.dataset.orderId;const row=id&&get("orders",id);return !!(loaded&&row&&canEdit(id)&&(noLoad(row)||remaining(row)>0||currentAssignee(id)));};
    const rows=()=>[...table.querySelectorAll("[data-order-id]")];
    function paint(){
      const visible=new Set(rows().filter(eligible).map(tr=>tr.dataset.orderId));
      if(loaded)for(const id of chosen)if(!visible.has(id))chosen.delete(id);
      const old=target.value;target.innerHTML='<option value="">Elegir comprador…</option>'+memberOptions("",assignmentBuyers());if([...target.options].some(o=>o.value===old))target.value=old;
      bar.style.display=selection.active?"flex":"none";
      launch.textContent=selection.active?"✓ Selección activa · toca los productos":"✓ Seleccionar productos";
      const nav=$("nav");if(nav){const top=nav.getBoundingClientRect().top;bar.style.bottom=(top>window.innerHeight/2?Math.max(8,window.innerHeight-top+8):80)+"px";}
      for(const ctrl of bar.querySelectorAll("button,select")){ctrl.style.cssText="margin:0;min-height:36px;font-size:14px;padding:5px 8px;flex:0 1 auto;max-width:100%";}
      bar.querySelector("[data-total]").style.flexBasis="100%";
      table.dataset.sgSelecting=selection.active?"1":"0";
      bar.querySelector("[data-total]").textContent=chosen.size+" seleccionados";
      const selectedRows=[...chosen].map(id=>get("orders",id));
      const hasNoLoad=selectedRows.some(noLoad);
      assignButton.disabled=!chosen.size||!target.value||assignmentBusy||noLoadBusy||hasNoLoad;
      for(const ctrl of bar.querySelectorAll("[data-mine],[data-clear]"))ctrl.disabled=!chosen.size||assignmentBusy||noLoadBusy||hasNoLoad;
      bar.querySelector("[data-no-load]").disabled=!chosen.size||assignmentBusy||noLoadBusy||!selectedRows.every(canNoLoad);
      const dropButton=bar.querySelector("[data-drop-rest]");
      dropButton.disabled=!chosen.size||assignmentBusy||noLoadBusy||!selectedRows.every(restOf);
      dropButton.hidden=dropButton.disabled;if(dropButton.hidden)dropButton.style.display="none";
      bar.querySelector("[data-restore-load]").disabled=!chosen.size||assignmentBusy||noLoadBusy||!selectedRows.every(noLoad);
      bar.querySelector("[data-edit-load-reason]").disabled=bar.querySelector("[data-restore-load]").disabled;
      bar.querySelector("[data-delete-orders]").disabled=!chosen.size||assignmentBusy||noLoadBusy||selectedRows.some(row=>!row||linked(row).length);
      for(const tr of rows()){
        const on=chosen.has(tr.dataset.orderId);tr.classList.toggle("sg-order-selected",on);tr.setAttribute("aria-selected",String(on));
        tr.style.outline=on?"3px solid #ba8c27":"";tr.style.outlineOffset="-3px";
        const product=tr.querySelector('[data-field="product"]');
        if(product){product.style.userSelect="none";product.style.webkitTouchCallout="none";product.style.touchAction="pan-y";product.title="Toca para editar; mantén pulsado para asignar comprador";let mark=product.querySelector(".sg-selection-mark");if(selection.active&&eligible(tr)){if(!mark){mark=document.createElement("span");mark.className="sg-selection-mark";mark.style.cssText="display:inline-block;margin-right:5px;color:#865b07;font-weight:900";product.prepend(mark);}mark.textContent=on?"☑":"☐";}else mark?.remove();}
      }
    }
    function toggle(tr){if(!eligible(tr))return;const id=tr.dataset.orderId;chosen.has(id)?chosen.delete(id):chosen.add(id);paint();}
    function cancel(){selection.active=false;chosen.clear();paint();$("dailySheet")?.querySelector("table")?.sgRefreshSelection?.();}
    async function apply(buyer){
      if(!chosen.size||assignmentBusy||noLoadBusy||holdSelection!==selection||[...chosen].some(id=>noLoad(get("orders",id))))return;
      if(buyer&&!canChooseBuyer(buyer))return toast("Comprador no autorizado.");
      if(!buyer&&!confirm("¿Retirar la asignación de los pedidos seleccionados?"))return;
      try{const count=await assign([...chosen],buyer);cancel();if(count!==null){if(page==="quienpidehoy"&&todayUnassigned&&buyer){todayUnassigned=false;render();}toast("Asignación actualizada.");}}
      catch(e){toast(err(e));paint();}
    }
    bar.querySelector("[data-mine]").onclick=()=>{const mine=ownAssignmentTarget();if(mine)void apply(mine);else toast("No tienes comprador asociado.");};
    target.onchange=()=>{assignButton.disabled=!chosen.size||!target.value||assignmentBusy||noLoadBusy||[...chosen].some(id=>noLoad(get("orders",id)));};
    assignButton.onclick=()=>{if(target.value)void apply(target.value);};
    bar.querySelector("[data-clear]").onclick=()=>apply(null);
    async function applyNoLoad(restore,editing=false){
      if(noLoadBusy||holdSelection!==selection)return;
      try{if(await changeNoLoad([...chosen],restore,editing)){cancel();toast(restore?"Pedido reactivado.":editing?"Observación guardada.":"Marcado: No se carga.");}}
      catch(e){toast(err(e));}
      finally{render();}
    }
    bar.querySelector("[data-no-load]").onclick=()=>applyNoLoad(false);
    bar.querySelector("[data-drop-rest]").onclick=async()=>{
      if(noLoadBusy||holdSelection!==selection)return;
      try{if(await dropRest([...chosen])){cancel();toast("Resto quitado. El pedido queda en lo comprado.");}}
      catch(e){toast(err(e));}
      finally{render();}
    };
    bar.querySelector("[data-restore-load]").onclick=()=>applyNoLoad(true);
    bar.querySelector("[data-edit-load-reason]").onclick=()=>applyNoLoad(false,true);
    bar.querySelector("[data-delete-orders]").onclick=async()=>{
      if(noLoadBusy||assignmentBusy||holdSelection!==selection||!chosen.size)return;
      const lines=[...chosen].map(id=>get("orders",id)).filter(Boolean);
      if(lines.some(row=>linked(row).length))return toast("Hay pedidos con compras anotadas. Elimina antes esas compras.");
      if(!await window.sgAsk("¿Eliminar "+(lines.length===1?productName(lines[0]):lines.length+" pedidos")+"? No se puede deshacer.","Eliminar"))return;
      const account=scope();noLoadBusy=true;let done=0;
      try{
        for(const row of lines){
          if(scope()!==account)throw Error("La sesión ha cambiado.");
          const {data,error}=await api.from("sg_orders").delete().eq("workspace_id",workspace).eq("id",row.id).select("id");
          if(error)throw error;
          if(!data?.length)throw Error("No se ha confirmado la eliminación de "+productName(row)+".");
          records.orders=records.orders.filter(item=>item.id!==row.id);done++;
        }
        cancel();toast(done===1?"Pedido eliminado.":done+" pedidos eliminados.");
      }catch(e){toast((done?done+" eliminados. ":"")+err(e));}
      finally{noLoadBusy=false;try{sgSyncDirty=true;await sync();}catch{}render();}
    };
    bar.querySelector("[data-cancel]").onclick=cancel;
    const productOrRow=e=>!e.target.closest("input,select,a,textarea,button:not([data-field='product'])");
    function clearHold(){clearTimeout(timer);start=null;}
    table.addEventListener("pointerdown",e=>{
      if(e.button!==0||!productOrRow(e)||selection.active)return;
      const tr=e.target.closest("[data-order-id]");if(!tr)return;
      if(!loaded){toast("Sincronizando compradores. Vuelve a intentarlo.");return;}
      if(!eligible(tr))return;
      start=[e.clientX,e.clientY];clearTimeout(timer);
      timer=setTimeout(()=>{
        if(!table.isConnected||holdSelection!==selection||!start||!eligible(tr))return;
        selection.active=true;heldOrderClick={id:tr.dataset.orderId,until:Date.now()+10000};toggle(tr);
        try{navigator.vibrate?.(35);}catch{}
      },500);
    });
    table.addEventListener("pointermove",e=>{if(start&&Math.hypot(e.clientX-start[0],e.clientY-start[1])>12)clearHold();});
    for(const event of ["pointerup","pointercancel","pointerleave"])table.addEventListener(event,clearHold);
    table.addEventListener("contextmenu",e=>{if(productOrRow(e)&&e.target.closest("[data-order-id]"))e.preventDefault();});
    table.addEventListener("click",e=>{
      if(!selection.active)return;
      const tr=e.target.closest("[data-order-id]");if(!tr)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(eligible(tr))toggle(tr);else toast("Este pedido no está disponible para asignar.");
    },true);
    table.sgRefreshSelection=paint;paint();
  }
  function decorateOrders() {
    const sheet = $("dailySheet");
    if (!sheet) {holdSelection=null;document.getElementById("sg-buyer-selection-dock")?.remove();return;}
    const table = sheet.querySelector("table");
    const heading = table?.querySelector("thead tr");
    if (!heading) return;
    const summary = page === "resumenpedidos";
    if (summary) {
      decorateAssignmentQueue(sheet);
      sheet.querySelector(".sg-work-buyer-filter")?.remove();
      if (!inAssignmentQueue()) table.before(buyerFilter());
      decorateSummaryAssignments(sheet, table, heading);
    }
    if(page==="quienpidehoy"){if(!sheet.querySelector(".sg-today-list-mode")){const modes=document.createElement("div");modes.className="sg-today-list-mode";modes.style.cssText="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0";for(const [flag,label] of [[false,"Todos mis pendientes"],[true,"Solo sin asignar"]]){const btn=document.createElement("button");btn.type="button";btn.className=flag===todayUnassigned?"primary":"secondary";btn.textContent=label;btn.setAttribute("aria-pressed",String(flag===todayUnassigned));btn.onclick=()=>{if(flag===todayUnassigned)return;todayUnassigned=flag;holdSelection=null;render();};modes.append(btn);}sheet.querySelector("h2").after(modes);}for(const tr of table.querySelectorAll("[data-order-id]")){const assigned=assignments.get(tr.dataset.orderId)?.assignee;tr.classList.toggle("sg-today-claimed",!!assigned&&ownVisible(assigned));const cell=tr.querySelector('[data-field="product"]');if(cell&&!assigned&&loaded&&!cell.querySelector(".sg-today-free")){const tag=document.createElement("small");tag.className="sg-today-free";tag.textContent="Sin asignar";tag.style.cssText="display:block;font-size:10px;color:#805c16;font-weight:600";cell.append(tag);}else if(assigned)cell?.querySelector(".sg-today-free")?.remove();}if(!sheet.querySelector(".sg-today-claim-hint")){const hint=document.createElement("small");hint.className="sg-today-claim-hint";hint.textContent=!loaded?(teamError?"No se pudieron cargar las asignaciones. Pulsa Actualizar.":"Cargando tus asignaciones…"):todayUnassigned?"Selecciona varios productos y pulsa Asignarme.":"Tus pedidos y los de tu grupo en verde. Los pedidos sin asignar son visibles para todos los compradores.";table.before(hint);}}
    enableLongSelection(sheet,table);
    if (!sheet.querySelector("[data-print-orders]")) {
      const section = document.createElement("div");
      section.className = "actions";
      section.innerHTML = '<button type="button" data-print-orders>Imprimir cliente</button>'
        + '<button type="button" data-print-all>Imprimir todos</button><button type="button" data-print-buyer>Imprimir por comprador</button>';
      table.after(section);
      section.querySelector("[data-print-buyer]").onclick = () => choosePrintBuyer(sgClientDate());
      section.querySelector("[data-print-orders]").onclick = () => printOrders($("dailyClient").value, sgClientDate(), page === "quienpidehoy" ? "today" : summary);
      section.querySelector("[data-print-all]").onclick = () => printOrders("", sgClientDate(), page === "quienpidehoy" ? "today" : summary);
    }
  }

  const loadKind = ({row,purchase}) => unit(row)==="pales" && purchase && !(Number(d(row).sgBoughtPallets)>0) && Number(d(row).boxes)>0 ? "cajas" : unit(row);
  // Purchased pallets count once, independently of receipt confirmation.
  function boughtLoadPallets(lines) {
    const seen=new Set();
    return lines.reduce((sum,line)=>{
      if(!line.purchase||line.noLoad||seen.has(line.row.id)||loadKind(line)!=="pales")return sum;
      const n=Number(d(line.row).sgBoughtPallets);
      if(!Number.isFinite(n)||n<=0)return sum;
      seen.add(line.row.id);
      return sum+n;
    },0);
  }
  const loadProduct = displayProduct;
  function loadGroups(rows) {
    const groups = new Map();
    for(const line of rows) {
      const id=d(line.row).clientId;
      if(!groups.has(id)) groups.set(id,[]);
      groups.get(id).push(line);
    }
    return [...groups.entries()].sort((a,b)=>name(a[0]).localeCompare(name(b[0]),"es")).map(([id,lines])=>{
      const kinds=[...new Set(["pales","cajas","sacos","kg",...lines.map(loadKind)])];
      return '<tr><th colspan="3" style="color:#17613c;font-size:1.15em">'+esc(name(id))+' · '+esc(qty(boughtLoadPallets(lines)))+' palets comprados</th></tr>'+kinds.map(kind=>{
        const subset=lines.filter(line=>loadKind(line)===kind).sort((a,b)=>sgCompareMerchandise(d(a.row),d(b.row),kind,kind));
        if(!subset.length)return "";
        const label=({pales:"PALETS",cajas:"cajas",sacos:"Sacos",kg:"Kilos"})[kind]||kind;
        return '<tr><th colspan="3" style="background:#e5efe8;color:#183b27">'+esc(label)+'</th></tr>'+subset.map(line=>loadRow(line,false)).join("");
      }).join("");
    }).join("");
  }
  // Boxes or sacks per pallet, asked here in Cargas to whoever can teach it (owner and managers).
  // Lines ordered in pallets count as whole pallets and never teach this.
  let palletFormats = null, palletFormatRows = [], palletFormatsScope = "", palletFormatsLoading = false, palletTeacher = false;
  const formatKey = (product, unit) => String(product || "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g," ") + "|" + unit;
  const palletName = x => [x.product,x.variety,x.caliber || x.calibre].map(v => String(v || "").trim()).filter(Boolean).join(" ");
  async function loadPalletFormats() {
    const key = scope();
    if (palletFormatsLoading || (palletFormats && palletFormatsScope === key)) return;
    palletFormatsLoading = true;
    try {
      const [{ data, error }, allowed] = await Promise.all([
        api.from("sg10_manual_pallet_formats").select("id,product,unit,base,capacity,packaging,supplier,created_at").eq("workspace_id",workspace).eq("base","120x100").order("product").limit(2000),
        api.rpc("sg10_can_teach_pallets",{space:workspace}),
      ]);
      if (error || scope() !== key) return;
      // Before the database rule exists, owners and managers keep their access.
      palletTeacher = allowed.error ? Boolean(window.sg10CanTeachPallets?.()) : allowed.data === true;
      palletFormatRows = data || []; palletFormats = new Set(palletFormatRows.map(row => formatKey(row.product,row.unit))); palletFormatsScope = key;
      if (["cargas","formatos"].includes(page) && !document.querySelector("dialog[open]")) render();
    } finally { palletFormatsLoading = false; }
  }
 function missingFormats(from, to) {
    const wanted = new Map();
    for (const row of records.orders) {
      const x = d(row), unit = x.quantityUnit || "cajas";
      if (!(x.date >= from && x.date <= to) || !["cajas","sacos"].includes(unit) || cancelled.has(x.status) || noLoad(row)) continue;
      const product = palletName(x), id = formatKey(product,unit);
      if (!product || palletFormats.has(id)) continue;
      const item = wanted.get(id) || { product, unit, lines: 0, amount: 0 };
      item.lines++; item.amount += Number(x.boxes) || 0; wanted.set(id,item);
    }
    return [...wanted.values()].sort((a,b) => b.lines - a.lines || b.amount - a.amount);
  }
  const formatRow = (item, note) => '<div class="item" style="display:grid;grid-template-columns:1fr 6.5em auto;gap:8px;align-items:center"><span><b>' + esc(item.product) + '</b><br><small>' + esc(note) + '</small></span>'
    + '<input inputmode="decimal" aria-label="' + esc(item.unit === "sacos" ? "Sacos por palet" : "Cajas por palet") + '" placeholder="' + (item.unit === "sacos" ? "Sacos" : "Cajas") + '" data-format-amount>'
    + '<button type="button" data-format-save data-product="' + esc(item.product) + '" data-unit="' + esc(item.unit) + '">Guardar</button></div>';
  function formatQuestions(day) {
    if (!palletFormats || palletFormatsScope !== scope()) { void loadPalletFormats(); return ""; }
    if (!palletTeacher) return "";
    const list = missingFormats(day, day);
    if (!list.length) return "";
    return '<details class="card sg-pallet-formats" open><summary><strong>Palets: ¿cuántas caben?</strong> · faltan ' + list.length + ' géneros de hoy</summary>'
      + '<p class="muted">Cuántas cajas o sacos caben en un palet completo. Se apunta una vez y sirve para calcular los palets de las cargas.</p>'
      + list.slice(0,5).map(item => formatRow(item, qty(item.amount) + " " + item.unit + " hoy")).join("")
      + '<p class="muted"><a href="#" onclick="sgGo(\'formatos\');return false">Ver todos los formatos</a></p><p role="status" data-format-status></p></details>';
  }
  // Tab with every format: add, remove, and what is still missing from the last 30 days.
  function formatsPage() {
    if (!palletFormats || palletFormatsScope !== scope()) { void loadPalletFormats(); return '<section class="card"><h2>Formatos de palet</h2><p>Cargando…</p></section>'; }
    const editor = palletTeacher, today = sgClientDate();
    const from = new Date(Date.parse(today + "T12:00:00Z") - 30 * 864e5).toISOString().slice(0,10);
    const missing = editor ? missingFormats(from, today) : [];
    const known = [...new Set(records.orders.map(row => palletName(d(row))).filter(Boolean))].slice(0,800);
    return '<section class="card sg-pallet-formats" id="sgFormats"><h2>Formatos de palet</h2>'
      + '<p class="muted">Cuántas cajas o sacos de cada género caben en un palet completo (base 120×100). Sirve para calcular los palets de las cargas. Lo pedido en palets cuenta siempre como un palet entero.</p>'
      + (editor ? '<h3>Añadir</h3><div style="display:flex;flex-wrap:wrap;gap:8px;align-items:end"><label style="flex:1 1 14em;min-width:0">Género<input list="sgFormatProducts" data-new-product placeholder="Ej. Puerros"></label>'
        + '<label style="flex:0 1 7em">Unidad<select data-new-unit><option value="cajas">Cajas</option><option value="sacos">Sacos</option></select></label>'
        + '<label style="flex:0 1 6.5em">Por palet<input inputmode="decimal" data-new-amount placeholder="120"></label><button type="button" data-format-add>Añadir</button></div>'
        + '<datalist id="sgFormatProducts">' + known.map(name => '<option value="' + esc(name) + '">').join("") + '</datalist>' : "")
      + '<p role="status" data-format-status></p>'
      + (missing.length ? '<h3>Faltan por apuntar · ' + missing.length + '</h3><p class="muted">Géneros pedidos en cajas o sacos en los últimos 30 días, de más a menos pedidos.</p>' + missing.slice(0,25).map(item => formatRow(item, item.lines + " pedidos · " + item.unit)).join("") : "")
      + '<h3>Apuntados · ' + palletFormatRows.length + '</h3>'
      + (palletFormatRows.length ? '<table><thead><tr><th scope="col">Género</th><th scope="col">Por palet</th>' + (editor ? '<th scope="col"></th>' : "") + '</tr></thead><tbody>'
        + palletFormatRows.map(row => '<tr><td>' + esc(row.product) + (row.packaging ? '<br><small>' + esc(row.packaging) + '</small>' : "") + (row.supplier ? '<br><small>' + esc(row.supplier) + '</small>' : "") + '</td><td>' + esc(row.capacity + " " + row.unit) + '</td>'
          + (editor ? '<td><button type="button" class="secondary" data-format-delete="' + esc(row.id) + '" data-product="' + esc(row.product) + '">Borrar</button></td>' : "") + '</tr>').join("") + '</tbody></table>'
        : '<p>Todavía no hay ninguno.</p>') + '</section>';
  }
  window.sg10PalletFormats = formatsPage;
  async function saveFormat(product, unit, amount, status) {
    if (!product) { if (status) status.textContent = "Pon el género."; return false; }
    if (!Number.isInteger(amount) || amount < 1 || amount > 10000) { if (status) status.textContent = "Pon cuántas caben, un número entero."; return false; }
    const key = scope();
    const { error } = await api.from("sg10_manual_pallet_formats").insert({ workspace_id: workspace, product, supplier: "", packaging: "", unit, base: "120x100", capacity: amount });
    if (error && error.code !== "23505") throw Error(error.code === "42501" ? "No tienes permiso para apuntar formatos." : "No se ha podido guardar.");
    if (scope() !== key) return false;
    palletFormatsScope = ""; await loadPalletFormats();
    // If the list could not be read again, still hide what was just saved.
    palletFormats?.add(formatKey(product,unit));
    toast(product + ": " + amount + " " + unit + " por palet.");
    render();
    return true;
  }
  document.addEventListener("click", async event => {
    const button = event.target.closest("[data-format-save]");
    if (!button || button.disabled) return;
    const box = button.closest(".sg-pallet-formats"), status = box?.querySelector("[data-format-status]");
    button.disabled = true;
    try { if (!await saveFormat(button.dataset.product, button.dataset.unit, Number(String(button.previousElementSibling?.value || "").replace(",",".")), status)) button.disabled = false; }
    catch (error) { if (status) status.textContent = error.message; button.disabled = false; }
  });
  document.addEventListener("click", async event => {
    const add = event.target.closest("[data-format-add]"), remove = event.target.closest("[data-format-delete]");
    if (!add && !remove) return;
    const box = event.target.closest("#sgFormats"), status = box?.querySelector("[data-format-status]"), button = add || remove;
    if (button.disabled) return;
    if (remove && !await window.sgAsk("¿Borrar el formato de " + remove.dataset.product + "?","Borrar")) return;
    button.disabled = true;
    try {
      if (add) {
        if (!await saveFormat(box.querySelector("[data-new-product]").value.trim().slice(0,160), box.querySelector("[data-new-unit]").value, Number(String(box.querySelector("[data-new-amount]").value).replace(",",".")), status)) button.disabled = false;
        return;
      }
      const key = scope();
      const { data, error } = await api.from("sg10_manual_pallet_formats").delete().eq("workspace_id",workspace).eq("id",remove.dataset.formatDelete).select("id");
      if (error || !data?.length) throw Error(error?.code === "42501" || !data?.length ? "No tienes permiso para borrar formatos." : "No se ha podido borrar.");
      if (scope() !== key) return;
      palletFormatsScope = ""; await loadPalletFormats(); toast("Formato borrado."); render();
    } catch (error) { if (status) status.textContent = error.message; button.disabled = false; }
  });
  function loads(day, purchases) {
    const orders = records.orders.filter(row => d(row).date === day && (!cancelled.has(d(row).status)||noLoad(row)));
    const purchasesByOrder = new Map();
    for (const purchase of purchases) {
      const orderId = d(purchase).orderId;
      if (!purchasesByOrder.has(orderId)) purchasesByOrder.set(orderId, []);
      purchasesByOrder.get(orderId).push(purchase);
    }
    const shown = new Set();
    const lines = [];
    for (const order of orders) {
      if(noLoad(order)){lines.push({row:order,outstanding:Number(d(order).boxes)||0,noLoad:true});continue;}
      const customer = d(order).clientId;
      const linked = (purchasesByOrder.get(order.id) || []).filter(purchase => d(purchase).clientId === customer);
      for (const purchase of linked) {
        lines.push({ row: purchase, purchase: true });
        shown.add(purchase.id);
      }
      const key = unit(order) === "pales" ? "sgBoughtPallets" : "boxes";
      const matching = linked.filter(purchase => unit(purchase) === unit(order) && Number(d(purchase)[key]) > 0);
      const allocated = matching.reduce((total, purchase) => total + Number(d(purchase)[key]), 0);
      const outstanding = Math.round((Number(d(order).boxes) - allocated) * 1000) / 1000;
      if (!linked.length || (matching.length === linked.length && outstanding > 0)) lines.push({ row: order, outstanding });
    }
    for (const purchase of purchases) if (!shown.has(purchase.id)) lines.push({ row: purchase, purchase: true });

    const visibleClients = records.clients.filter(row => lines.some(line => d(line.row).clientId === row.id));
    const client = visibleClients.some(row => row.id === sgNavClient) ? sgNavClient : "";
    const customerOptions = '<option value="">Todos los clientes</option>' + visibleClients.map(row =>
      '<option value="' + esc(row.id) + '"' + (row.id === client ? " selected" : "") + ">" + esc(name(row.id)) + "</option>").join("");
    const rows = lines.filter(line => !client || d(line.row).clientId === client);
    const kg = purchases.filter(row => !client || d(row).clientId === client)
      .reduce((total, row) => total + kilos(d(row)), 0);
    return '<section class="card" id="sgReception" data-loads data-client="' + esc(client) + '"><h2>Cargas</h2>'
      + '<div class="sg-reception-filters"><button type="button" data-reception-step="-1" aria-label="Cliente anterior">‹</button>'
      + '<select aria-label="Cliente" id="sg10LoadCompany">' + customerOptions + '</select>'
      + '<button type="button" data-reception-step="1" aria-label="Cliente siguiente">›</button>'
      + '<input type="date" aria-label="Fecha de carga" id="sg10LoadDate" value="' + esc(day) + '"></div>'
      + '<p><strong>'+esc(qty(boughtLoadPallets(rows)))+' palets comprados para carga</strong> · incluye pendientes de recepción</p>'
      + '<p class="muted">Kilos registrados en la fecha: <strong>' + esc(qty(kg)) + ' kg</strong></p>'
      + formatQuestions(day)
      + '<details><summary>Más opciones</summary><div class="sg10-tools">'
      + '<button type="button" onclick="sg10PrintLoad()">Imprimir hoja A4</button>'
      + '<button type="button" onclick="sgGo(\'pales\')">Palets por cliente</button>'
      + '<button type="button" onclick="sg10Ops(\'camera\')">Recuento con cámara</button></div></details>'
      + (rows.length ? '<table><thead><tr><th scope="col">Producto</th><th scope="col">Puesto</th><th scope="col">Recepción</th></tr></thead><tbody>'
        + loadGroups(rows) + '</tbody></table>'
        : '<p>Sin mercancía para esta selección.</p>') + '</section>';
  }

  function receiptState(line) {
    const {row,purchase,outstanding,unallocated}=line,x=d(row),kind=loadKind(line);
    const expected=purchase?(kind==="pales"?Number(x.sgBoughtPallets):Number(x.boxes)):Number(outstanding);
    const confirmed=!unallocated&&(Boolean(x.receivedAt)||(purchase&&x.status==="Cargado"));
    const actual=!unallocated&&x.sgReceivedUnit===kind&&Number.isSafeInteger(x.sgReceivedQuantity)&&x.sgReceivedQuantity>=0?x.sgReceivedQuantity:null;
    const missing=Number.isFinite(expected)&&expected>0?Math.max(0,Math.round((expected-(actual===null?(confirmed?expected:0):actual))*1000)/1000):null;
    return {kind,expected,confirmed,actual,missing,complete:confirmed&&missing===0};
  }
  function receptionSummary(lines,selected) {
    const groups=new Map();
    for(const line of lines){
      if(line.noLoad)continue;
      const s=receiptState(line);if(s.complete)continue;
      const id=d(line.row).clientId;if(!groups.has(id))groups.set(id,[]);
      const product=productName(line.row)||"Producto",supplier=d(line.row).supplier||"";
      const text=s.missing===null?"Cantidad por comprobar":s.missing>0?qty(s.missing)+" "+s.kind+" pendientes":"Cantidad anotada · falta confirmar";
      groups.get(id).push({product,supplier,text});
    }
    const clients=[...groups].sort(([a],[b])=>a===selected?-1:b===selected?1:name(a).localeCompare(name(b),"es"));
    return '<details id="sgReceptionPending" style="margin:10px 0"><summary style="font-weight:700">Género pendiente por cliente · '+clients.length+' clientes</summary>'+
      (clients.length?clients.map(([id,items])=>'<section style="border:1px solid #d6ded9;border-radius:8px;margin:6px 0;padding:8px"><strong>'+esc(name(id))+' · '+items.length+' artículos</strong>'+items.sort((a,b)=>a.product.localeCompare(b.product,"es")).map(item=>'<div data-sg-photo-product="'+esc(item.product)+'" style="color:#c43b30;font-weight:600;margin:4px 0">'+esc(item.product)+' — '+esc(item.text)+(item.supplier?' · '+esc(item.supplier):'')+'</div>').join("")+'</section>').join(""):'<p style="color:#208b49;font-weight:700">✓ No queda mercancía pendiente.</p>')+'</details>';
  }
  function loadRow({ row, purchase, outstanding, noLoad: skipped, unallocated }, showClient) {
    const x = d(row);
    const product = loadProduct(row,loadKind({row,purchase})) || "Producto";
    const amount = purchase ? Number(x.boxes) : outstanding;
    const pallets = purchase && unit(row) === "pales";
    let quantity = amount > 0 ? amountLabel(row, amount) : "";
    if (pallets && Number(x.sgBoughtPallets) > 0) quantity = amountLabel(row, Number(x.sgBoughtPallets));
    else if (pallets && amount > 0) quantity = qty(amount) + " " + sgUnitLabel({ quantityUnit: "cajas" }, amount);
    const receipt=receiptState({row,purchase,outstanding,unallocated});
    const received=receipt.confirmed;
    const label = received ? "Recepción confirmada de " : "Confirmar recepción de ";
    if(skipped)return '<tr class="sg-no-load" style="color:#a22626"><td><s data-sg-photo-product="'+esc(x.product||'')+'" data-sg-photo-variety="'+esc(x.variety||'')+'">'+esc([quantity,product].filter(Boolean).join(" "))+'</s> <b>NO SE CARGA</b></td><td>—</td><td>NO SE CARGA</td></tr>';
    const control = unallocated?'<small>Pendiente de compra</small>':purchase
      ? '<button type="button" data-receipt="' + esc(row.id) + '" aria-label="' + esc(label + product) + '"'
        + (received ? ' class="primary" style="background:#208b49;color:white;opacity:1" disabled>✓ Recibido' : ' class="secondary" style="white-space:nowrap;min-height:40px">✓ Recibir') + '</button>'
      : String(x.supplier||"").trim()&&!purchase
        ? '<button type="button" data-order-receipt="'+esc(row.id)+'" aria-label="'+esc(label+product)+'"'+(received?' class="primary" style="background:#208b49;color:white;opacity:1" disabled>✓ Recibido':' class="secondary" style="white-space:nowrap;min-height:40px">✓ Recibir')+'</button>'
        : '<small>Pendiente</small>';
    const countedUnit=loadKind({row,purchase}), countExpected=countedUnit==="pales"&&purchase?Number(x.sgBoughtPallets):amount;
    const canRecordQuantity=!unallocated&&(purchase||String(x.supplier||"").trim())&&["cajas","sacos","bultos"].includes(countedUnit)&&Number.isSafeInteger(countExpected)&&countExpected>0;
    const actual=typeof x.sgReceivedQuantity==="number"&&x.sgReceivedUnit===countedUnit&&Number.isSafeInteger(x.sgReceivedQuantity)&&x.sgReceivedQuantity>=0?x.sgReceivedQuantity:null;
    const delta=actual===null?0:actual-countExpected;
    const actualLabel=actual===null||!canRecordQuantity?"":'<small style="display:block;font-weight:700;color:'+(delta?"#ad3827":"#208b49")+'">Recibidas: '+esc(qty(actual))+' '+esc(countedUnit)+(delta?' · '+(delta<0?"Faltan ":"Sobran ")+esc(qty(Math.abs(delta))):" · Coincide")+'</small>';
    const actualControl=canRecordQuantity?'<button type="button" class="secondary" style="min-height:36px;margin-top:4px" data-actual-receipt="'+esc(row.id)+'" data-actual-source="'+(purchase?"purchases":"orders")+'" data-actual-expected="'+esc(countExpected)+'" data-actual-unit="'+esc(countedUnit)+'" aria-label="'+esc("Anotar cantidad recibida de "+product)+'">'+(actual===null?"Cantidad recibida":"Cambiar cantidad")+'</button>':"";
    const cameraControl=!unallocated&&["cajas","sacos","bultos","pales"].includes(countedUnit)&&Number.isFinite(countExpected)&&countExpected>0?'<button type="button" class="secondary" style="min-height:36px;margin-top:4px" data-article-camera="'+esc(row.id)+'" data-article-source="'+(purchase?"purchases":"orders")+'" data-article-amount="'+esc(countExpected)+'" data-article-unit="'+esc(countedUnit)+'" aria-label="'+esc("Contar "+product+" con cámara")+'">📷 Contar</button>':"";
    return '<tr class="' + (receipt.complete ? "done" : "pending") + '"><td><span class="sg-load-cell" style="color:'+(receipt.complete?"#208b49":"#c43b30")+'">'
      + (showClient ? '<small>' + esc(clientName(row)) + '</small>' : '')
      + '<b data-sg-photo-product="'+esc(x.product||'')+'" data-sg-photo-variety="'+esc(x.variety||'')+'">' + esc([quantity, product].filter(Boolean).join(" ")) + '</b><small style="display:block;font-weight:700">'+(receipt.complete?'✓ Recibido':received?'Recepción parcial':'Pendiente de recepción')+'</small>'+actualLabel+'</span></td><td><span class="sg-load-cell">'
      + esc(x.supplier || "—") + '</span></td><td>' + control + actualControl + cameraControl + '</td></tr>';
  }

  function reception(showLoads = false) {
    const day = sgClientDate();
    const purchases = records.purchases.filter(row => d(row).date === day && !cancelled.has(d(row).status) && !noLoad(get("orders",d(row).orderId)));
    if (showLoads) return loads(day, purchases);
    const lines = purchases.map(row=>({row,purchase:true}));
    for(const row of records.orders){
      const x=d(row);
      if(x.date!==day||cancelled.has(x.status)||noLoad(row))continue;
      const related=purchases.filter(p=>d(p).orderId===row.id&&d(p).clientId===x.clientId);
      if(!related.length){lines.push({row,outstanding:Number(x.boxes)||0,unallocated:!String(x.supplier||"").trim()});continue;}
      const key=unit(row)==="pales"?"sgBoughtPallets":"boxes";
      if(related.every(p=>unit(p)===unit(row)&&Number(d(p)[key])>0)){
        const outstanding=Math.round((Number(x.boxes)-related.reduce((sum,p)=>sum+Number(d(p)[key]),0))*1000)/1000;
        if(outstanding>0)lines.push({row,outstanding,unallocated:true});
      }
    }
    const visibleClients = records.clients.filter(row => lines.some(line => d(line.row).clientId === row.id)).sort((a,b) => name(a.id).localeCompare(name(b.id),"es"));
    const client = visibleClients.some(row => row.id === sgNavClient) ? sgNavClient : visibleClients[0]?.id || "";
    const clientOptions = visibleClients.map(row => '<option value="' + esc(row.id) + '"' + (row.id === client ? " selected" : "") + ">" + esc(d(row).name) + "</option>").join("");
    const rows = lines.filter(line => d(line.row).clientId === client).sort((a,b) =>
      Number(receiptState(a).complete)-Number(receiptState(b).complete) || productName(a.row).localeCompare(productName(b.row),"es"));
    return '<section class="card" id="sgReception" data-client="' + esc(client) + '" data-reception-day="' + esc(day) + '"><h2>Recepción</h2>'
      + '<div class="sg-reception-filters"><button type="button" data-reception-step="-1" aria-label="Cliente anterior">‹</button>'
      + '<select aria-label="Cliente de recepción" id="sgReceptionClient">' + clientOptions + '</select>'
      + '<button type="button" data-reception-step="1" aria-label="Cliente siguiente">›</button>'
      + '<input type="date" aria-label="Fecha de recepción" id="sgReceptionDate" value="' + esc(day) + '"></div>'
      + '<div class="actions"><button type="button" class="primary" data-reception-camera>📷 Recuento con cámara</button><button type="button" onclick="sgGo(\'pales\')">Previsión de palets</button></div>'
      + '<p><strong>'+esc(qty(boughtLoadPallets(rows)))+' palets comprados para carga</strong> · incluye pendientes de recepción</p>'
      + receptionSummary(lines,client)
      + '<table><thead><tr><th>Producto</th><th>Puesto</th><th>Recepción</th></tr></thead><tbody>'
      + loadGroups(rows)
      + '</tbody></table>' + (rows.length ? '<p class="muted">Desliza para cambiar de cliente.</p>' : '<p>Sin mercancía anotada para esta fecha.</p>') + "</section>";
  }
  function decorateReception() {
    const panel = $("sgReception");
    if (!panel) return;
    const camera=panel.querySelector("[data-reception-camera]");
    if(camera)camera.onclick=()=>{if(typeof window.sg10Ops==="function")window.sg10Ops("camera");else toast("No se ha cargado la cámara. Actualiza la aplicación.");};
    for(const button of panel.querySelectorAll("[data-article-camera]"))button.onclick=()=>{
      if(typeof window.sg10Ops!=="function")return toast("No se ha cargado la cámara. Actualiza la aplicación.");
      const source=button.dataset.articleSource,row=get(source,button.dataset.articleCamera),x=d(row);
      if(!row||cancelled.has(x.status)||noLoad(source==="orders"?row:get("orders",x.orderId)))return toast("Actualiza la recepción antes de contar.");
      window.sg10Ops("cameraArticle",{source,id:row.id,expected:Number(button.dataset.articleAmount),unit:button.dataset.articleUnit});
    };
    for(const button of panel.querySelectorAll("[data-actual-receipt]"))button.onclick=()=>{
      const source=button.dataset.actualSource,id=button.dataset.actualReceipt,row=get(source,id),x=d(row),expected=Number(button.dataset.actualExpected),kind=button.dataset.actualUnit,account=scope();
      if(!row||!["orders","purchases"].includes(source)||cancelled.has(x.status)||noLoad(source==="orders"?row:get("orders",x.orderId))||source==="orders"&&(!String(x.supplier||"").trim()||linked(row).length))return toast("Actualiza la recepción antes de anotar.");
      const current=x.sgReceivedUnit===kind&&Number.isSafeInteger(x.sgReceivedQuantity)&&x.sgReceivedQuantity>=0?x.sgReceivedQuantity:expected;
      const dialog=document.createElement("dialog");dialog.className="sg10-dialog";
      dialog.innerHTML='<form style="padding:16px;display:grid;gap:12px;min-width:0"><h2>Cantidad recibida</h2><strong>'+esc(productName(row))+'</strong><p>Pedido / compra: '+esc(qty(expected))+' '+esc(kind)+'</p><label>¿Cuántas han llegado realmente?<input name="actual" type="number" inputmode="numeric" min="0" max="100000" step="1" required value="'+esc(current)+'"></label><p data-delta role="status"></p><p class="muted">No se modifica el pedido ni la compra. Si faltan cajas puedes actualizar el total cuando llegue el resto.</p><div class="actions"><button type="submit" class="primary">Guardar cantidad</button><button type="button" data-cancel>Cancelar</button></div><p data-error role="status"></p></form>';
      document.body.append(dialog);dialog.addEventListener("close",()=>dialog.remove(),{once:true});
      const form=dialog.querySelector("form"),input=form.elements.actual,note=dialog.querySelector("[data-delta]"),error=dialog.querySelector("[data-error]");
      const paint=()=>{const n=input.valueAsNumber;note.textContent=!Number.isSafeInteger(n)||n<0||n>100000?"Introduce una cantidad entera válida.":n===expected?"Coincide con lo anotado.":(n<expected?"Faltan ":"Sobran ")+qty(Math.abs(n-expected))+" "+kind;};
      input.oninput=paint;paint();dialog.querySelector("[data-cancel]").onclick=()=>dialog.close();
      form.onsubmit=async e=>{e.preventDefault();const n=input.valueAsNumber,latest=get(source,id);if(!Number.isSafeInteger(n)||n<0||n>100000)return;if(scope()!==account||!latest||latest.updated_at!==row.updated_at){error.textContent="El registro cambió. Cierra y vuelve a abrirlo.";return;}const submit=form.querySelector("[type=submit]");submit.disabled=true;
        try{
          const body={...d(latest),sgReceivedQuantity:n,sgReceivedUnit:kind,sgReceivedQuantityAt:new Date().toISOString(),sgReceivedQuantityBy:user.id};
          const table=source==="orders"?"sg_orders":"sg_purchases";
          const result=await api.from(table).update({data:body,updated_by:user.id}).eq("workspace_id",workspace).eq("id",id).eq("updated_at",latest.updated_at).select("id,data,updated_at");
          if(result.error)throw result.error;if(!result.data?.length)throw Error("El registro cambió en otro dispositivo. Actualiza la lista.");
          if(scope()!==account)return;const saved=result.data[0];records[source]=[saved,...records[source].filter(r=>r.id!==id)];dialog.close();if(page==="recepcion"||page==="cargas")render();toast("Cantidad recibida guardada.");
        }catch(e){error.textContent=err(e);submit.disabled=false;}
      };dialog.showModal();input.focus();input.select();
    };
    const picker = $("sgReceptionClient") || $("sg10LoadCompany");
    const datePicker = $("sgReceptionDate") || $("sg10LoadDate");
    const clients = [...picker.options].map(option => option.value);
    const step = direction => {
      if (clients.length < 2) return;
      sgNavClient = clients[(clients.indexOf(panel.dataset.client) + direction + clients.length) % clients.length];
      render();
    };
    datePicker.onchange = event => { if (event.target.value) { sgNavDate = event.target.value; render(); } };
    picker.onchange = () => { sgNavClient = picker.value; render(); };
    for (const button of panel.querySelectorAll("[data-reception-step]")) {
      button.disabled = clients.length < 2;
      button.onclick = () => step(Number(button.dataset.receptionStep));
    }
    let start;
    panel.addEventListener("touchstart", event => {
      const touch = event.touches[0];
      start = event.touches.length === 1 && !event.target.closest("input,select,button") ? [touch.clientX,touch.clientY] : null;
    }, { passive: true });
    panel.addEventListener("touchcancel", () => { start = null; }, { passive: true });
    panel.addEventListener("touchend", event => {
      if (!start || !event.changedTouches.length) return;
      const touch = event.changedTouches[0], dx = touch.clientX - start[0], dy = touch.clientY - start[1];
      start = null;
      if (Math.abs(dx) > 65 && Math.abs(dx) > 1.5 * Math.abs(dy)) step(dx < 0 ? 1 : -1);
    }, { passive: true });
    for (const button of panel.querySelectorAll("[data-order-receipt]:not(:disabled)")) button.onclick = async () => {
      const account=scope(), row=get("orders",button.dataset.orderReceipt), x=d(row);
      if(!row||cancelled.has(x.status)||!String(x.supplier||"").trim()||records.purchases.some(p=>!cancelled.has(d(p).status)&&d(p).orderId===row.id))return toast("Actualiza la recepción antes de confirmar.");
      button.disabled=true;
      try{
        await save("orders",{...x,receivedAt:new Date().toISOString(),receivedBy:user.id},row.id,row.updated_at);
        if(scope()!==account)return;
        if(page==="recepcion"||page==="cargas")render();
        toast("Recepción confirmada.");
      }catch(error){button.disabled=false;toast(err(error));}
    };
    for (const button of panel.querySelectorAll("[data-receipt]:not(:disabled)")) button.onclick = async () => {
      const account = scope();
      button.disabled = true;
      try {
        const { data, error } = await api.rpc("sg10_confirm_reception", { space: workspace, purchase_id: button.dataset.receipt });
        if (error) throw error;
        if (scope() !== account) return;
        if (data?.id) {
          records.purchases = [data,...records.purchases.filter(row => row.id !== data.id)];
          toast("Recepción confirmada.");
        } else {
          await sync(true);
          toast("La línea ya se confirmó o cambió en otro dispositivo.");
        }
        if (page === "recepcion" || page === "cargas") render();
      } catch (error) { button.disabled = false; toast(err(error)); }
    };
  }

  function moneyLabel(line) {
    const value = price(line);
    return line.price == null && line.priceCents == null ? "" : fmt(value) + "/" + (line.priceUnit === "pale" ? "palet" : line.priceUnit || "kg");
  }
  function printLine(row, amount, prefix = "", details = false) {
    const data = d(row);
    const purchases = linked(row);
    const prices = [...new Set(purchases.map(p => moneyLabel(d(p))).filter(Boolean))];
    const suppliers = [...new Set(purchases.map(p => d(p).supplier).filter(Boolean))];
    if (!prices.length && moneyLabel(data)) prices.push(moneyLabel(data));
    if (!suppliers.length && data.supplier) suppliers.push(data.supplier);
    const activeBuyer = currentAssignee(row.id);
    const creditedBuyers = [...new Set([activeBuyer, ...purchases.map(p => d(p).buyerId)].filter(uid => members.has(uid) || buyers.has(uid)).map(buyerKey))];
    return { quantity: amountLabel(row, amount), product: prefix + (details ? displayProduct(row) : [displayProduct(row), data.notes].filter(Boolean).join(" · ")),
      price: prices.join(" · "), supplier: suppliers.join(" · "), buyers: creditedBuyers.map(person).join(" · ") };
  }
  function printOrders(client, day, summary = false) {
    if (!loaded) { toast("Sincroniza la lista de empleados para imprimir."); return false; }
    const groups = new Map();
    for (const row of (summary?ordersOn(day,client):records.orders.filter(row=>orderDate(row)===day&&(!client||d(row).clientId===client)&&(!cancelled.has(d(row).status)||noLoad(row)))).sort((a,b)=>sgCompareMerchandise(d(a),d(b)))) {
      if (summary === "today" ? !window.sg10WhoTodayVisible?.(row) : summary && !summaryVisible(row)) continue;
      const clientId = d(row).clientId;
      if (!groups.has(clientId)) groups.set(clientId, { company: clientName(row), lines: [] });
      groups.get(clientId).lines.push({...printLine(row, Number(d(row).boxes) || 0),noLoad:noLoad(row),reason:noLoad(row)?String(d(row).sgNoCargaReason||""):""});
    }
    const heading = summary === "today" ? "Pendientes de hoy · " : summary ? "Resumen de pedidos · " : "Pedidos · ";
    const documents = [...groups.values()].sort((a,b) => a.company.localeCompare(b.company,"es"))
      .map(({company,lines}) => ({title:heading+company,lines}));
    return printSheet(day, documents);
  }
  // Printing permission is independent of purchase assignment and list visibility.
  // Every staff member may print all clients, any client and any buyer's list.
  const canPrintAllBuyers = () => role==="owner" || role==="employee";
  function buyerPrintDocuments(day,id,allAccess) {
    const rows=allAccess
      ? ordersOn(day).filter(row=>remaining(row)>0 && buyerKey(currentAssignee(row.id))===buyerKey(id))
          .sort((a,b)=>sgCompareMerchandise(d(a),d(b)) || clientName(a).localeCompare(clientName(b),"es"))
      : listRows(day,id,"");
    const groups=new Map();
    for(const row of rows){const key=d(row).clientId;if(!groups.has(key))groups.set(key,{company:clientName(row),lines:[]});groups.get(key).lines.push(printLine(row,remaining(row),"",true));}
    return [...groups.values()].sort((a,b)=>a.company.localeCompare(b.company,"es")).map(g=>({title:"Compra · "+(id?person(id):"Sin asignar")+" · "+g.company,lines:g.lines}));
  }
  function choosePrintBuyer(day) {
    if (!loaded) return toast("Sincroniza la lista de empleados para imprimir.");
    const allAccess=canPrintAllBuyers();
    const available=buyersSorted().filter(b=>allAccess||ownVisible(b.id));
    const dialog=document.createElement("dialog");
    dialog.innerHTML='<h2>Imprimir por comprador</h2><label>Comprador<select><option value="">Seleccionar comprador</option>'+memberOptions("",available)+'</select></label><div class="actions"><button type="button" data-print>Imprimir seleccionado</button>'+(allAccess?'<button type="button" data-print-everyone>Imprimir todos los pendientes</button>':'')+'<button type="button" data-close>Cancelar</button></div>';
    document.body.append(dialog);
    dialog.onclose=()=>dialog.remove();
    dialog.querySelector("[data-close]").onclick=()=>dialog.close();
    dialog.querySelector("[data-print]").onclick=()=>{
      const id=dialog.querySelector("select").value;
      if(!id || !available.some(b=>b.id===id))return toast("Selecciona un comprador.");
      if(printSheet(day,buyerPrintDocuments(day,id,canPrintAllBuyers())))dialog.close();
    };
    const allButton=dialog.querySelector("[data-print-everyone]");
    if(allButton)allButton.onclick=()=>{
      if(!canPrintAllBuyers())return;
      const ids=[...new Set(ordersOn(day).filter(row=>remaining(row)>0).map(row=>buyerKey(currentAssignee(row.id))))];
      ids.sort((a,b)=>!a?1:!b?-1:person(a).localeCompare(person(b),"es"));
      const documents=ids.flatMap(id=>buyerPrintDocuments(day,id,true));
      if(printSheet(day,documents))dialog.close();
    };
    dialog.showModal();
  }
  function printList(day, assignee, filter, compact) {
    if (!loaded) { toast("Sincroniza la lista de empleados para imprimir."); return false; }
    const rows = listRows(day, assignee, filter);
    const lines = compact ? [...groupsFor(rows).values()].flatMap(group => {
      const child = group.map(row => ({ ...printLine(row, remaining(row), "", true), product: "↳ " + clientName(row) }));
      const same = field => new Set(child.map(item => item[field])).size === 1 ? child[0][field] : "";
      return [{
        quantity: amountLabel(group[0], groupTotal(group)), product: displayProduct(group[0]), price: same("price"),
        supplier: same("supplier"), buyers: groupMemberIds(group).filter(Boolean).map(person).join(" · "), subtotal: true,
      }, ...child];
    }) : rows.map(row => printLine(row, remaining(row), clientName(row) + " · ", true));
    const title = assignee ? "Compra · " + person(assignee) : "Compra general";
    return printSheet(day, lines.length ? [{title,lines}] : []);
  }
  // A4 landscape (the Android app always prints landscape): two measured columns,
  // each reserved for a single client; long clients continue with "(sigue)".
  function packColumns(docs) {
    const close = "</tbody></table>";
    const columns = [];
    let frame;
    try {
      frame=document.createElement("iframe");
      frame.setAttribute("aria-hidden","true");
      frame.tabIndex=-1;
      frame.style.cssText="position:fixed;left:-10000px;top:0;width:132mm;height:195mm;visibility:hidden;pointer-events:none;border:0";
      document.body.append(frame);
      const doc=frame.contentDocument;
      doc.open();
      doc.write('<!doctype html><html><head><meta charset="utf-8"><style>'+printStyle+'</style></head><body><main><section id="sg-col"></section></main><div id="sg-height" style="height:186mm"></div></body></html>');
      doc.close();
      // Android can enlarge text on screen (system font size / WebView text zoom) but
      // prints at the real size. Measure that zoom and widen and heighten the
      // measuring column by the same factor, so it wraps and fills like paper.
      const probe=doc.createElement("div");
      probe.innerHTML='<span id="sg-pt" style="display:block;height:100pt"></span><span id="sg-txt" style="display:block;font:100pt/1 Arial,sans-serif;white-space:nowrap">X</span>';
      doc.body.append(probe);
      const ptBox=doc.getElementById("sg-pt").getBoundingClientRect().height, txtBox=doc.getElementById("sg-txt").getBoundingClientRect().height;
      probe.remove();
      const zoom=ptBox&&txtBox?Math.min(4,Math.max(1,txtBox/ptBox)):1;
      if(zoom>1.03){
        frame.style.width=(132*zoom)+"mm";frame.style.height=(195*zoom)+"mm";
        doc.getElementById("sg-height").style.height=(186*zoom)+"mm";
      }
      const col=doc.getElementById("sg-col"), limit=doc.getElementById("sg-height").getBoundingClientRect().height;
      if(!limit)throw Error("Print layout unavailable");
      const fits=()=>col.getBoundingClientRect().height<=limit;
      let current=[];
      const flush=()=>{if(current.length)columns.push(current);current=[];col.innerHTML="";};
      for(const entry of docs){
        let seg=null;
        for(const row of entry.rows){
          if(!seg){
            if(current.length)flush();
            col.innerHTML=entry.open(false)+row+close;
            if(!col.getBoundingClientRect().height)throw Error("Print layout unavailable");
            seg={open:entry.open,cont:false,rows:[row]};current.push(seg);
            continue;
          }
          const body=col.lastElementChild.tBodies[0];
          body.insertAdjacentHTML("beforeend",row);
          if(!fits()){
            body.lastElementChild.remove();
            flush();
            col.innerHTML=entry.open(true)+row+close;
            seg={open:entry.open,cont:true,rows:[row]};current.push(seg);
          }else seg.rows.push(row);
        }
      }
      if(current.length)columns.push(current);
    }catch(error){
      columns.length=0;
      let current=[],weight=0;
      const header=4,capacity=32;
      for(const entry of docs){
        let seg=null;
        entry.rows.forEach((row,i)=>{
          const cost=entry.weights?.[i]||Math.max(1,Math.ceil(String(row).replace(/<[^>]*>/g,"").length/35));
          const needed=cost+(seg?0:header);
          if(current.length&&(!seg||weight+needed>capacity)){
            columns.push(current);current=[];weight=0;
            if(seg){seg={open:entry.open,cont:true,rows:[]};current.push(seg);weight=header;}
          }
          if(!seg){seg={open:entry.open,cont:false,rows:[]};current.push(seg);weight+=header;}
          seg.rows.push(row);weight+=cost;
        });
      }
      if(current.length)columns.push(current);
    }finally{frame?.remove();}
    const renderColumn = column => "<section>" + (column||[]).map(seg => seg.open(seg.cont)+seg.rows.join("")+close).join("") + "</section>";
    let html="";
    for(let index=0;index<columns.length;index+=2){
      html+='<article><div class="sg-work-print-columns">'+renderColumn(columns[index])+renderColumn(columns[index+1])+"</div></article>";
    }
    return html;
  }
  window.sg10PackPrintColumns = packColumns;
  function printPages(documents, day) {
    const fields = ["quantity","product","price","supplier","buyers"];
    const renderRow = item => '<tr' + (item.subtotal ? ' class="sg-work-print-group"' : "") + ">" + fields
      .map(field => "<td>" + (item.noLoad?(field==="product"?"<s>"+esc(item[field])+"</s> <b>NO SE CARGA</b>"+(item.reason?"<div style=\"font-size:0.92em;white-space:pre-wrap\">Motivo: "+esc(item.reason)+"</div>":""):field==="quantity"?"<s>"+esc(item[field])+"</s>":"—"):esc(item[field])) + "</td>").join("") + "</tr>";
    const weight = item => Math.max(1,Math.ceil((String(item.product||"").length+(item.reason?item.reason.length+22:0))/16),Math.ceil(String(item.buyers||"").length/11),Math.ceil(String(item.price||"").length/6),Math.ceil(String(item.supplier||"").length/8),Math.ceil(String(item.quantity||"").length/7));
    return packColumns(documents.map(({title,lines}) => ({
      open: cont => `<table>
      <colgroup><col style="width:16%"><col style="width:37%"><col style="width:11%"><col style="width:17%"><col style="width:19%"></colgroup>
      <thead><tr class="sg-print-client"><th colspan="5"><h2>${esc(title)}${cont?" (sigue)":""}</h2><p>${esc(day)}</p></th></tr><tr><th>Cant.</th><th>Mercancía</th><th>Precio</th><th>Puesto</th><th>Empleado</th></tr></thead><tbody>`,
      rows: lines.map(renderRow),
      weights: lines.map(weight)
    })));
  }
  // Prepare a self-contained printable document; never send business data to an external service.
  let printDocument="";
  const printStyle="@page{size:A4 landscape;margin:8mm 10mm}html,body{margin:0;padding:0;width:100%;min-width:0;-webkit-text-size-adjust:100%;text-size-adjust:100%}body{color:#111;background:#fff;font:12.5pt/1.22 Arial,sans-serif}main{width:100%;max-width:100%;min-width:0;margin:0;padding:0;box-sizing:border-box}article,.sg-work-print-columns>section{min-width:0}article{break-inside:avoid;page-break-inside:avoid}article+article,main>section+section{break-before:page;page-break-before:always}.sg-work-print-columns{display:table;width:100%;table-layout:fixed;border-spacing:0}.sg-work-print-columns>section{display:table-cell;width:50%;vertical-align:top;box-sizing:border-box;padding:0 2mm}.sg-work-print-columns td:first-child{white-space:normal;overflow-wrap:anywhere;font-size:12.5pt}h2,p{margin:0 0 1mm;text-align:center}h2{font-size:15pt;color:#174b35}h3{font-size:13pt;margin:1mm 0}header{font-weight:bold;text-align:center;color:#174b35;border-bottom:1px solid #174b35;margin:0 0 3mm;padding:2mm}table{width:100%;table-layout:fixed;border-collapse:collapse;font:12.5pt/1.22 Arial,sans-serif}section>table+table{margin-top:3mm}th,td{font:inherit;border:.2mm solid #888;padding:.4mm;text-align:left;overflow-wrap:anywhere}th{font-weight:bold}thead{display:table-header-group}.sg-print-client th{text-align:center;border:0;padding:.5mm 0 1mm}.sg-print-client h2{margin:0;color:#174b35}.sg-print-client p{margin:0;font-weight:normal}.sg-load-print{width:100%}tr{break-inside:avoid;page-break-inside:avoid}.sg-work-print-group td{font-weight:bold;border-top:.45mm solid #444}button,input,select{display:none!important}";
  // The Android app (SGFixedPrint) draws each sheet itself: A4 landscape, two
  // 368.5pt columns, 11pt text on 14pt lines, and it keeps the column breaks it
  // receives. Re-cut the columns here with those exact measures so every column
  // is filled to the bottom. One client per column; long clients continue in the
  // next column with "(sigue)". Any problem falls back to the prepared document.
  function nativeRepack(html){
    const COL=368.5,TOP=24,BOTTOM=571,FONT=11,LINE=14,PAD=2,SAFE=.96;
    const ctx=document.createElement("canvas").getContext("2d");
    const wrapCount=(text,width,size,bold)=>{
      ctx.font=(bold?"bold ":"")+size+"px Roboto, Arial, sans-serif";
      let count=0;
      for(const paragraph of String(text).split(/\r?\n/)){
        let rest=paragraph.trim();
        if(!rest){count++;continue;}
        while(rest){
          let n=rest.length;
          while(n>1&&ctx.measureText(rest.slice(0,n)).width>width*SAFE)n--;
          if(n<rest.length){const space=rest.lastIndexOf(" ",n-1);if(space>0&&space>=n/2)n=space;}
          count++;rest=rest.slice(n).trim();
        }
      }
      return Math.max(1,count);
    };
    const doc=new DOMParser().parseFromString(html,"text/html");
    const tables=[...doc.querySelectorAll("main > article table, main > section table")];
    if(!tables.length)return html;
    const clients=[];
    for(const table of tables){
      const h2=table.querySelector("h2"), head=table.tHead, body=table.tBodies[0];
      if(!h2||!head||!head.rows.length||!body)return html;
      const headers=[...head.rows[head.rows.length-1].cells].map(c=>c.textContent);
      if(headers.length!==2&&headers.length!==5)return html;
      const title=h2.textContent.replace(/ \(sigue\)$/,""), date=table.querySelector(".sg-print-client p")?.textContent||"";
      const last=clients[clients.length-1];
      const continues=h2.textContent.endsWith(" (sigue)")&&last&&last.title===title&&last.date===date;
      const target=continues?last:{title,date,headers,rows:[]};
      if(!continues)clients.push(target);
      target.rows.push(...body.rows);
    }
    const esc2=v=>String(v).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
    const columns=[];
    for(const client of clients){
      const weights=client.headers.length===2?[.72,.28]:[.15,.36,.15,.18,.16];
      const widths=weights.map(w=>COL*w);
      const lines=(cells,bold)=>{let max=1,i=0;for(const c of cells){const span=Math.max(1,c.colSpan||1);let w=0;for(let k=i;k<i+span;k++)w+=widths[k]||0;max=Math.max(max,wrapCount((c.textContent||"").trim(),w-2*PAD,FONT,bold));i+=span;}return max;};
      const headerHeight=cont=>17*wrapCount(client.title+(cont?" (sigue)":""),COL-4,14,true)+14*wrapCount(client.date,COL-4,11,false)+6+lines(client.headers.map(t=>({textContent:t,colSpan:1})),true)*LINE+2*PAD;
      let col=null,y=0;
      const start=cont=>{col={client,cont,rows:[]};columns.push(col);y=TOP+headerHeight(cont);};
      start(false);
      for(const row of client.rows){
        const bold=row.classList.contains("sg-work-print-group")||row.cells[0]?.tagName==="TH";
        const h=lines([...row.cells],bold)*LINE+2*PAD;
        if(col.rows.length&&y+h>BOTTOM)start(true);
        col.rows.push(row.outerHTML);y+=h;
      }
    }
    const render=col=>{if(!col)return "";const c=col.client;return '<table><thead><tr class="sg-print-client"><th colspan="'+c.headers.length+'"><h2>'+esc2(c.title+(col.cont?" (sigue)":""))+'</h2><p>'+esc2(c.date)+'</p></th></tr><tr>'+c.headers.map(t=>"<th>"+esc2(t)+"</th>").join("")+'</tr></thead><tbody>'+col.rows.join("")+"</tbody></table>";};
    let out="";
    for(let i=0;i<columns.length;i+=2)out+="<article>"+render(columns[i])+render(columns[i+1])+"</article>";
    return "<!doctype html><html><head><meta charset=\"utf-8\"></head><body><main>"+out+"</main></body></html>";
  }
  window.sg10NativePrintDocument=()=>{try{return nativeRepack(printDocument);}catch(error){return printDocument;}};
  window.sg10PrintPrepared=(target,title="SG Corredores")=>{
    if(!target||!target.children.length){toast("No hay mercancía para imprimir.");return false;}
    const clean=target.cloneNode(true);clean.querySelectorAll("button,input,select,script,iframe,object,embed,link,style").forEach(e=>e.remove());
    printDocument='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+esc(title)+'</title><style>'+printStyle+'</style></head><body><main>'+clean.innerHTML+'</main></body></html>';
    if(navigator.userAgent.includes("SGCorredoresAndroid/")){
      const nativeVersion=navigator.userAgent.match(/\bSGCorredoresAndroid\/(\d+)\.(\d+)(?:\b|\.)/);
      if(!nativeVersion||Number(nativeVersion[1])<1||(Number(nativeVersion[1])===1&&Number(nativeVersion[2])<5)){
        printDocument="";document.body.classList.remove("sg-work-print-active");
        if(confirm("Para imprimir desde la APK necesitas la actualización Android con impresión nativa. ¿Buscar actualización ahora?"))location.href="./native-update";
        return false;
      }
      location.href="./native-print";return true;
    }
    printDocument="";
    document.body.classList.add("sg-work-print-active");
    try{window.print();return true;}catch(e){document.body.classList.remove("sg-work-print-active");toast("No se pudo abrir la impresión: "+err(e));return false;}
  };
  function printSheet(day, documents) {
    if (!documents.length) { toast("No hay mercancía para imprimir."); return false; }
    let place = $("sg-work-print");
    if (!place) {
      place = document.createElement("main");
      place.id = "sg-work-print";
      document.body.append(place);
    }
    place.innerHTML = printPages(documents.filter(entry => entry.lines?.length), day);
    return window.sg10PrintPrepared(place,"SG Corredores · Pedidos y compras");
  }
  window.addEventListener("afterprint", () => document.body.classList.remove("sg-work-print-active"));

  function dateFrom(text, fallback) {
    const query = normalize(text);
    const explicit = text.match(/\b20\d{2}-\d{2}-\d{2}\b/)?.[0];
    if (explicit) return explicit;
    const offset = /\bpasado manana\b/.test(query) ? 2 : /\bmanana\b/.test(query) ? 1 : /\bayer\b/.test(query) ? -1 : /\bhoy\b/.test(query) ? 0 : null;
    if (offset == null) return fallback;
    const day = new Date(today() + "T12:00:00Z");
    day.setUTCDate(day.getUTCDate() + offset);
    return day.toISOString().slice(0, 10);
  }
  function entity(text, candidates) {
    const query = " " + normalize(text) + " ";
    const matches = candidates.map(item => ({ ...item, label: normalize(item.name) }))
      .filter(item => item.label && query.includes(" " + item.label + " "))
      .sort((a, b) => b.label.length - a.label.length);
    if (matches.length && (matches.length === 1 || matches[0].label.length > matches[1].label.length)) return matches[0].id;
    const partial = candidates.filter(item => normalize(item.name).split(" ").some(word =>
      word.length >= 4 && !["frutas","verduras","empleado","administrador"].includes(word) && query.includes(" " + word + " ")));
    return partial.length === 1 ? partial[0].id : "";
  }
  let pendingVoice;
  let pendingEmployee;
  function confirmAssignment(day, filter, target, answer) {
    if (role !== "owner" && target !== user.id && !buyers.has(target)) { answer("Elige un comprador de la lista."); return; }
    const rows = listRows(day, "", filter).filter(row => canEdit(row.id) && currentAssignee(row.id) !== target);
    if (!rows.length) { answer("No encuentro líneas pendientes de " + filter + " que puedas asignar."); return; }
    pendingVoice = { scope: scope(), expires: Date.now() + 120000, target,
      ids: rows.map(row => ({ id: row.id, revision: assignments.get(row.id)?.revision || 0 })) };
    answer("He encontrado " + rows.length + " líneas de " + filter + ". ¿Confirmas la asignación a " + person(target) + "?");
  }
  async function voice(text, answer) {
    if (!scope()) return false;
    const query = normalize(text).replace(/^(?:(?:oye )?aguacatin|oye santi)[ ]+/, "");
    const day = dateFrom(text, today());
    if (pendingEmployee) {
      const pending = pendingEmployee;
      pendingEmployee = null;
      if (pending.scope === scope() && pending.expires > Date.now()) {
        const target = /^(mi|yo|a mi|para mi)$/.test(query) ? ownAssignmentTarget() : entity(query, assigneesSorted());
        if (target) { confirmAssignment(pending.day, pending.filter, target, answer); return true; }
        if (/^(no|cancela)$/.test(query)) { answer("Asignación cancelada."); return true; }
      }
    }
    if (pendingVoice && /^(si|confirmo|confirmar|adelante|vale|no|cancela)$/.test(query)) {
      const pending = pendingVoice;
      pendingVoice = null;
      if (pending.scope !== scope() || pending.expires < Date.now()) { answer("La confirmación ha caducado. Pídeme la asignación otra vez."); return true; }
      if (/^(no|cancela)$/.test(query)) { answer("Asignación cancelada."); return true; }
      try {
        if (pending.ids.some(({ id, revision }) => (assignments.get(id)?.revision || 0) !== revision)) throw Error("Las asignaciones han cambiado. Dímelo otra vez.");
        const count = await assign(pending.ids.map(({ id }) => id), pending.target);
        if (count != null) answer(count ? count + " líneas asignadas a " + person(pending.target) + "." : "Las líneas ya estaban asignadas a " + person(pending.target) + ".");
      } catch (error) { answer(err(error)); }
      return true;
    }
    if (/^(?:(?:puedes|podrias) )?(?:imprime|imprimir|imprimeme|saca en papel)\b/.test(query)) {
      if (/\bmi lista|\bmis compras|\bmi compra/.test(query)) {
        if (printList(day, user.id, "", true)) answer("He abierto la impresión de tu lista de compra.");
      } else if (/\bcompra|\bcompras\b/.test(query)) {
        const target = entity(query, assigneesSorted());
        if (printList(day, target, "", !/\b(?:detallada|desglosada)\b/.test(query))) answer("He abierto la impresión de la lista de compra.");
      } else {
        const customer = entity(query, records.clients.map(row => ({ id: row.id, name: d(row).name })));
        if (!customer && /\b(?:de|para)\b/.test(query.replace(/\b(?:de|para) (?:hoy|ayer|manana|pasado manana)\b/, "")) && !/\btodos\b/.test(query)) {
          answer("¿De qué cliente quieres imprimir los pedidos?");
        } else if (printOrders(/\btodos\b/.test(query) ? "" : customer || sgSelectedClient(), day)) answer("He abierto la impresión de los pedidos.");
      }
      return true;
    }
    if (/\b(?:me queda|me falta|pendiente)\b.*\bcomprar\b|\b(?:mi lista de compra|mis compras pendientes)\b/.test(query)) {
      if (!loaded) { answer("Espera a que se sincronice la lista de empleados."); return true; }
      const lines = [...groupsFor(listRows(day, user.id)).values()];
      show(day, "", true);
      answer(lines.length ? "Te queda " + lines.slice(0, 8).map(group => amountLabel(group[0], groupTotal(group)) + " de " + productName(group[0])).join(", ")
        + (lines.length > 8 ? ". El resto está en tu lista." : ".") : "No tienes mercancía pendiente asignada para ese día.");
      return true;
    }
    const groupCommand = query.match(/^(?:agrupa|agrupar|agrupame)\s+(?:(?:todos?|todas?)\s+)?(?:(?:los|las)\s+)?(?:(?:pedidos|compras)\s+de\s+)?(.+)$/);
    if (groupCommand) {
      const filter = groupCommand[1].replace(/\s+(?:(?:de|para)\s+)?(?:hoy|ayer|manana|pasado manana|20\d{2} \d{2} \d{2})$/, "");
      grouped = true;
      const lines = listRows(day, "", filter);
      show(day, filter);
      answer(lines.length ? "He agrupado " + lines.length + " líneas pendientes de " + filter + " en la lista general." : "No encuentro mercancía pendiente de " + filter + " para ese día.");
      return true;
    }
    const command = query.match(/^(?:asigna(?:le|me)?|reparte)\s+(.+?)(?:\s+(?:al|a)\s+(.+))?$/);
    if (command) {
      if (!loaded) { answer("Espera a que se sincronice la lista de empleados."); return true; }
      const target = query.startsWith("asigname ") || /^(mi|yo)$/.test(command[2] || "") ? ownAssignmentTarget() : entity(command[2] || "", assigneesSorted());
      const filter = command[1].replace(/^(?:(?:todos?|todas?)\s+)?(?:(?:los|las)\s+)?(?:pedidos de\s+)?/, "")
        .replace(/\s+(?:(?:de|para)\s+)?(?:hoy|ayer|manana|pasado manana|20\d{2} \d{2} \d{2})$/, "");
      if (!target) {
        pendingEmployee = { scope: scope(), expires: Date.now() + 120000, day, filter };
        answer("¿A qué empleado se lo asigno?");
      } else confirmAssignment(day, filter, target, answer);
      return true;
    }
    return false;
  }

  window.sg10SummaryVisible = summaryVisible;
  window.sg10AssignmentQueueActive = inAssignmentQueue;
  window.sg10Reception = reception;
  window.sg10PrintLoad = () => {
    const panel=$("sgReception");
    if(!panel?.hasAttribute("data-loads")) return;
    const table=panel.querySelector("table");
    if(!table)return toast("No hay mercancía para imprimir.");
    const day=$("sg10LoadDate")?.value||sgClientDate();
    const docs=[];
    let entry=null;
    for(const tr of table.tBodies[0].rows){
      if(tr.cells.length===1 && tr.cells[0].style.fontSize){
        const title=tr.textContent.trim();
        entry={rows:[],open:cont=>'<table class="sg-load-print"><colgroup><col style="width:72%"><col style="width:28%"></colgroup><thead><tr class="sg-print-client"><th colspan="2"><h2>'+esc(title)+(cont?" (sigue)":"")+'</h2><p>'+esc(day)+'</p></th></tr><tr><th>Cantidad y producto</th><th>Puesto</th></tr></thead><tbody>'};
        docs.push(entry);continue;
      }
      if(!entry)continue;
      if(tr.cells.length===1){entry.rows.push('<tr class="sg-work-print-group"><th colspan="2">'+esc(tr.textContent.trim())+'</th></tr>');continue;}
      entry.rows.push('<tr><td>'+tr.cells[0].innerHTML+'</td><td>'+tr.cells[1].innerHTML+'</td></tr>');
    }
    const filled=docs.filter(d=>d.rows.some(r=>r.startsWith("<tr><td>")));
    if(!filled.length)return toast("No hay mercancía para imprimir.");
    const target=$("sg-work-print")||document.body.appendChild(Object.assign(document.createElement("main"),{id:"sg-work-print"}));
    target.innerHTML=packColumns(filled);
    return window.sg10PrintPrepared(target,"SG Corredores · Hoja de carga");
  };
  window.sg10CreateEmployeePin = createEmployeePin;
  window.sg10ReissueEmployeePin = reissueEmployeePin;
  window.sg10PendingQuantity = remaining;
  window.sg10DecorateOrderAssignments = decorateOrders;
  window.sg10ManageBuyers = manageBuyers;
  window.sgPrint82 = () => printOrders($("dailyClient")?.value || sgSelectedClient(), sgClientDate(), page === "quienpidehoy" ? "today" : page === "resumenpedidos");
  window.sg10PrintAllClients = () => printOrders("", sgClientDate(), page === "quienpidehoy" ? "today" : page === "resumenpedidos");
  window.sg10PrintByBuyer = () => choosePrintBuyer(sgClientDate());
  window.sg10WorkVoice = voice;
  window.sg10WorkDate = dateFrom;
  const ask = window.askAgu;
  window.askAgu = async () => {
    const input = $("aguQuestion");
    if (input?.value && await voice(input.value, text => { $("aguBubble").textContent = text; window.aguSay?.(text); })) { input.value = ""; return; }
    return ask?.();
  };
  const baseRender = render;
  render = function (...args) {
    connect();
    if (page !== "resumenpedidos") assignmentQueue = false;
    if (page !== "quienpidehoy") todayUnassigned = false;
    if(!["hoja","pedidos","resumenpedidos","quienpidehoy"].includes(page)){holdSelection=null;document.getElementById("sg-buyer-selection-dock")?.remove();}
    if (page !== "micompra") {
      // Keep the user's view on refresh, but never expand the summary on first entry.
      const root=$("content"), before=page==="recepcion"?$("sgReception"):null;
      const snapshot=before?.hasAttribute("data-reception-day")?{
        client:before.dataset.client,day:before.dataset.receptionDay,scroll:root.scrollTop,
        expanded:before.querySelector("#sgReceptionPending")?.open===true
      }:null;
      const result = baseRender.apply(this,args);
      if (page === "recepcion" || page === "cargas") decorateReception();
      const after=page==="recepcion"?$("sgReception"):null;
      if(snapshot&&after&&snapshot.client===after.dataset.client&&snapshot.day===after.dataset.receptionDay){
        const summary=after.querySelector("#sgReceptionPending");
        if(summary)summary.open=snapshot.expanded;
        root.scrollTop=snapshot.scroll;
      }
      return result;
    }
    if ($("app").style.display === "none") return;
    draw();
  };
})();
