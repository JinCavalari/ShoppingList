
import {
    auth,
    loginGoogle,
    logout,
    observeAuth,
    createProduct,
    watchProducts,
    updateProduct,
    deleteProduct,
    createList,
    watchMyLists,
    getList,
    inviteByEmail,
    watchMembers,
    changeMemberRole,
    removeMember,
    rejectInvite,
    watchMyInvites,
    acceptInvite,
    addListItem,
    getListItems,
    watchItemStatuses,
    changeItemStatus,
    saveListItem,
    leaveList,
    removeListItem
} from "./firebase.js";

const $ = id => document.getElementById(id);

let currentUser = null;
let currentList = null;
let currentRole = null;
let products = [];
let lists = [];
let items = [];
let statuses = {};

let stopLists = null;
let stopProducts = null;
let stopInvites = null;
let stopStatuses = null;
let stopMembers = null;

let dialogAction = null;

const unitsOptions = document.getElementById("item-unit").querySelectorAll("option");
const units = Array.from(unitsOptions).map(option => option.value);
console.log("Unidades disponíveis:", units);

function toast(message) {
    const element = $("toast");
    element.textContent = message;
    element.classList.add("show");

    setTimeout(() => element.classList.remove("show"), 3000);
}

function showError(error) {
    console.error(error);
    toast(error.message || "Ocorreu um erro.");
}

function showDialog(title, content, action) {
    $("dialog-title").textContent = title;
    $("dialog-content").innerHTML = content;
    dialogAction = action;
    $("generic-dialog").showModal();
}

$("dialog-cancel").addEventListener("click", () => {
    $("generic-dialog").close();
    dialogAction = null;
});

$("dialog-form").addEventListener("submit", async event => {
    event.preventDefault();

    if (!dialogAction) return;

    try {
        await dialogAction(new FormData(event.currentTarget));
        $("generic-dialog").close();
        dialogAction = null;
    } catch (error) {
        showError(error);
    }
});

// --------------------------------------------------
// AUTENTICAÇÃO
// --------------------------------------------------

$("login-button").addEventListener("click", async () => {
    try {
        await loginGoogle();
    } catch (error) {
        showError(error);
    }
});

$("user-area").addEventListener("click", async event => {
    if (event.target.id !== "logout-button") return;

    try {
        await logout();
    } catch (error) {
        showError(error);
    }
});

observeAuth(user => {
    currentUser = user;

    if (!user) {
        stopAllListeners();
        $("login-screen").classList.remove("hidden");
        $("main-screen").classList.add("hidden");
        $("user-area").innerHTML = "";
        return;
    }

    $("login-screen").classList.add("hidden");
    $("main-screen").classList.remove("hidden");

    $("user-area").innerHTML = `
        <button id="install-button" class="primary-button hidden">
            ↓ Instalar aplicativo
        </button>

        <img src="${escapeAttribute(user.photoURL || "")}" alt="">
        <span>${escapeHTML(user.displayName || user.email)}</span>
        <button id="logout-button" class="secondary-button">Sair</button>
    `;

    updateInstallButton();

    startListeners();
});

// --------------------------------------------------
// SEGURANÇA DE TEXTO NA INTERFACE
// --------------------------------------------------

function escapeHTML(value = "") {
    return String(value).replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    })[char]);
}

function escapeAttribute(value = "") {
    return escapeHTML(value);
}

// --------------------------------------------------
// LISTENERS PRINCIPAIS
// --------------------------------------------------

function stopAllListeners() {
    stopLists?.();
    stopProducts?.();
    stopInvites?.();
    stopStatuses?.();
    stopMembers?.();

    stopMembers = null;
    stopLists = null;
    stopProducts = null;
    stopInvites = null;
    stopStatuses = null;
}

function startListeners() {
    stopAllListeners();

    console.log("Iniciando listeners para:", currentUser.uid);

    stopLists = watchMyLists(
        currentUser.uid,
        data => {
            lists = data;
            renderLists();
        },
        error => console.error("ERRO AO CARREGAR LISTAS:", error)
    );

    stopProducts = watchProducts(
        currentUser.uid,
        data => {
            console.log("Produtos recebidos:", data);
            products = data;
            renderProducts();
            renderProductSelect();
        }
    );

    stopInvites = watchMyInvites(
        currentUser.email,
        data => {
            renderInvites(data);
        },
        error => console.error("ERRO AO CARREGAR CONVITES:", error)
    );
}

// --------------------------------------------------
// ABAS
// --------------------------------------------------

document.querySelectorAll(".tab").forEach(button => {
    button.addEventListener("click", () => {
        document.querySelectorAll(".tab").forEach(tab => {
            tab.classList.remove("active");
        });

        button.classList.add("active");

        document.querySelectorAll(".tab-content").forEach(content => {
            content.classList.add("hidden");
        });

        $(`${button.dataset.tab}-tab`).classList.remove("hidden");
        $("list-screen").classList.add("hidden");
    });
});

// --------------------------------------------------
// LISTAS
// --------------------------------------------------

$("new-list-button").addEventListener("click", () => {
    showDialog(
        "Nova lista",
        `
      <label>Nome da lista</label>
      <input name="name" required maxlength="80" placeholder="Ex.: Compras do mês">
    `,
        async form => {
            const name = form.get("name").trim();
            if (!name) return;

            await createList(currentUser.uid, name, currentUser.email);
            toast("Lista criada.");
        }
    );
});

function renderLists() {
    const container = $("lists-container");

    if (!lists.length) {
        container.innerHTML = `<div class="empty-state">Você ainda não tem listas. Crie sua primeira lista!</div>`;
        return;
    }

    container.innerHTML = lists.map(list => `
    <article class="card">
      <div>
        <h3>${escapeHTML(list.name)}</h3>
        <p>${list.role === "owner" ? "Proprietário" : list.role === "editor" ? "Pode editar" : "Somente visualização"}</p>
      </div>
      <div class="card-actions">
        <button class="primary-button" data-open-list="${escapeAttribute(list.id)}">Abrir</button>
      </div>
    </article>
  `).join("");
}

$("lists-container").addEventListener("click", event => {
    const button = event.target.closest("[data-open-list]");
    if (button) openList(button.dataset.openList);
});

async function openList(listId) {
    try {
        console.log("1. Abrindo lista:", listId);

        const list = lists.find(item => item.id === listId);

        if (!list) {
            throw new Error("Lista não encontrada na variável lists.");
        }

        currentList = await getList(listId);

        if (currentUser.uid === currentList.ownerId && !currentList.ownerEmail) {
            const { updateListOwnerEmail } = await import("./firebase.js");

            await updateListOwnerEmail(currentList.id, currentUser.email);

            currentList.ownerEmail = currentUser.email.toLowerCase();

            console.log("E-mail do proprietário atualizado:", currentList.ownerEmail);
        }

        if (!currentList) {
            throw new Error("Não foi possível carregar os dados da lista.");
        }

        console.log("2. Dados da lista:", currentList);

        console.log("E-mail do proprietário:", currentList.ownerEmail);
        console.log("ID do proprietário:", currentList.ownerId);
        console.log("Usuário atual:", currentUser.uid);

        currentRole = list.role || "owner";

        stopMembers?.();

        stopMembers = watchMembers(
            listId,
            members => {
                renderMembers(members);
            },
            error => console.error("ERRO AO CARREGAR INTEGRANTES:", error)
        );

        $("list-title").textContent = currentList.name || "Lista sem nome";

        $("list-permission").textContent =
            currentRole === "owner" ? "Você é o proprietário desta lista." :
                currentRole === "editor" ? "Você pode editar esta lista." :
                    "Você tem permissão apenas para visualizar.";

        $("share-list-button").classList.toggle(
            "hidden",
            currentRole !== "owner"
        );
        $("leave-list-button").classList.toggle(
            "hidden",
            currentRole === "owner"
        );

        $("add-item-button").disabled = currentRole === "viewer";

        console.log("3. Carregando itens...");

        await refreshItems();

        console.log("4. Itens carregados:", items);

        stopStatuses?.();

        stopStatuses = watchItemStatuses(listId, data => {
            console.log("5. Status recebidos:", data);
            statuses = data;
            renderItems();
        });

        $("main-screen").classList.add("hidden");
        $("list-screen").classList.remove("hidden");

        history.pushState(
            { screen: "list", listId },
            "",
            `#lista-${encodeURIComponent(listId)}`
        );

        console.log("6. Tela da lista aberta!");

    } catch (error) {
        console.error("ERRO AO ABRIR LISTA:", error);
        showError(error);
    }
}

async function refreshItems() {
    if (!currentList) return;

    items = await getListItems(currentList.id);
    renderItems();
}

$("back-button").addEventListener("click", () => {
    if (!$("list-screen").classList.contains("hidden")) {
        history.back();
    }
});

$("refresh-list-button").addEventListener("click", async () => {
    try {
        await refreshItems();
        toast("Lista atualizada.");
    } catch (error) {
        showError(error);
    }
});

// --------------------------------------------------
// SAIR DA LISTA COMPARTILHADA
// --------------------------------------------------

$("leave-list-button").addEventListener("click", async () => {
    if (!currentList || currentRole === "owner") return;

    const confirmed = confirm(
        `Deseja realmente sair da lista "${currentList.name}"?\n\nVocê perderá acesso a esta lista.`
    );

    if (!confirmed) return;

    try {
        const listId = currentList.id;

        await leaveList(listId);

        stopStatuses?.();
        stopStatuses = null;

        stopMembers?.();
        stopMembers = null;

        currentList = null;
        currentRole = null;
        items = [];
        statuses = {};

        $("list-screen").classList.add("hidden");
        $("main-screen").classList.remove("hidden");

        toast("Você saiu da lista compartilhada.");
    } catch (error) {
        showError(error);
    }
});

// --------------------------------------------------
// CATÁLOGO DE PRODUTOS
// --------------------------------------------------

$("new-product-button").addEventListener("click", () => {
    showDialog(
        "Novo produto",
        `
          <label>Nome do produto</label>
          <input name="name" required maxlength="100" placeholder="Ex.: Leite integral">
        `,
        async form => {
            const name = form.get("name").trim();

            if (!name) return;

            await createProduct(currentUser.uid, { name });

            toast("Produto cadastrado.");
        }
    );
});

function renderProducts() {
    const container = $("products-container");

    if (!products.length) {
        container.innerHTML = `<div class="empty-state">Seu catálogo está vazio.</div>`;
        return;
    }

    container.innerHTML = products.map(product => `
        <article class="product-card">
            <div><strong>${escapeHTML(product.name)}</strong></div>
            <button class="secondary-button" data-edit-product="${escapeAttribute(product.id)}">Editar</button>
            <button class="danger-button" data-delete-product="${escapeAttribute(product.id)}">Excluir</button>
        </article>
    `).join("");
}

$("products-container").addEventListener("click", async event => {
    const edit = event.target.closest("[data-edit-product]");
    const remove = event.target.closest("[data-delete-product]");

    if (edit) {
        const product = products.find(p => p.id === edit.dataset.editProduct);

        showDialog(
            "Editar produto",
            `
        <label>Nome</label>
        <input name="name" required maxlength="100" value="${escapeAttribute(product.name)}">
      `,
            async form => {
                await updateProduct(currentUser.uid, product.id, {
                    name: form.get("name")
                });
                toast("Produto atualizado.");
            }
        );
    }

    if (remove) {
        const product = products.find(p => p.id === remove.dataset.deleteProduct);

        if (!confirm(`Excluir "${product.name}" do catálogo?`)) return;

        try {
            await deleteProduct(currentUser.uid, product.id);
            toast("Produto excluído.");
        } catch (error) {
            showError(error);
        }
    }
});

function renderProductSelect() {
    $("catalog-product").innerHTML = `
    <option value="">Escolha um produto (opcional)</option>
    ${products.map(p => `
      <option value="${escapeAttribute(p.id)}">${escapeHTML(p.name)}</option>
    `).join("")}
  `;
}

$("catalog-product").addEventListener("change", () => {
    const product = products.find(p => p.id === $("catalog-product").value);

    if (product) {
        $("item-name").value = product.name;
    }
});

// --------------------------------------------------
// ITENS
// --------------------------------------------------

$("add-item-button").addEventListener("click", async () => {
    if (!currentList || currentRole === "viewer") return;

    const product = products.find(p => p.id === $("catalog-product").value);
    const name = $("item-name").value.trim();

    if (!name) {
        toast("Informe o nome do item.");
        return;
    }

    try {
        await addListItem(currentList.id, {
            name,
            productId: product?.id || "",
            quantity: $("item-quantity").value.trim(),
            unit: $("item-unit").value,
            observation: $("item-observation").value.trim()
        });

        $("catalog-product").value = "";
        $("item-name").value = "";
        $("item-quantity").value = "";
        $("item-observation").value = "";

        await refreshItems();
        toast("Item adicionado.");
    } catch (error) {
        showError(error);
    }
});

function statusLabel(status) {
    return {
        pending: "Pendente",
        bought: "Comprado",
        missing: "Faltando"
    }[status] || "Pendente";
}

function renderItems() {
    const container = $("items-container");

    $("items-count").textContent = `${items.length} item(ns)`;

    if (!items.length) {
        container.innerHTML = `<div class="empty-state">Esta lista ainda não tem itens.</div>`;
        return;
    }

    container.innerHTML = items.map(item => {
        const status = statuses[item.id] || "pending";
        const editable = currentRole !== "viewer";

        return `
        <article class="item-card ${status === "bought" ? "item-bought" : status === "missing" ? "item-missing" : ""}">

            <div class="item-info">
                <h4>${escapeHTML(item.name)}</h4>
                <p>${escapeHTML(item.quantity || "—")} ${escapeHTML(item.unit || "")}</p>
                ${item.observation ? `<p>${escapeHTML(item.observation)}</p>` : ""}
                <p>Status: <strong>${statusLabel(status)}</strong></p>
            </div>

            <div class="item-actions">
                ${editable ? `
                    <button class="status-button status-pending"
                        data-status="pending"
                        data-id="${escapeAttribute(item.id)}"
                        title="Pendente" aria-label="Pendente">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="9"/>
                            <path d="M12 7v5l3 2"/>
                        </svg>
                    </button>

                    <button class="status-button status-bought"
                        data-status="bought"
                        data-id="${escapeAttribute(item.id)}"
                        title="Comprado" aria-label="Comprado">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <circle cx="12" cy="12" r="9"/>
                            <path d="m8 12 3 3 5-6"/>
                        </svg>
                    </button>

                    <button class="status-button status-missing"
                        data-status="missing"
                        data-id="${escapeAttribute(item.id)}"
                        title="Faltando" aria-label="Faltando">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M10.3 3.9 2.6 17.3A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.7L13.7 3.9a2 2 0 0 0-3.4 0Z"/>
                            <path d="M12 9v4"/>
                            <path d="M12 17h.01"/>
                        </svg>
                    </button>

                    <button class="secondary-button icon-button"
                        data-edit-item="${escapeAttribute(item.id)}"
                        title="Editar" aria-label="Editar">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M12 20h9"/>
                            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/>
                        </svg>
                    </button>

                    <button class="danger-button icon-button"
                        data-remove-item="${escapeAttribute(item.id)}"
                        title="Excluir" aria-label="Excluir">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                            <path d="M3 6h18"/>
                            <path d="M8 6V4h8v2"/>
                            <path d="m19 6-1 14H6L5 6"/>
                            <path d="M10 11v5M14 11v5"/>
                        </svg>
                    </button>
                ` : ""}
            </div>
        </article>
    `;
    }).join("");
}

$("items-container").addEventListener("click", async event => {
    const statusButton = event.target.closest("[data-status]");
    const editButton = event.target.closest("[data-edit-item]");
    const removeButton = event.target.closest("[data-remove-item]");

    try {
        if (statusButton) {
            if (currentRole === "viewer") return;

            await changeItemStatus(
                currentList.id,
                statusButton.dataset.id,
                statusButton.dataset.status
            );
        }

        if (editButton) {
            if (currentRole === "viewer") return;

            const item = items.find(i => i.id === editButton.dataset.editItem);

            const currentUnit = item.unit || "unidade";

            const availableUnits = units.includes(currentUnit)
                ? units
                : [...units, currentUnit];

            showDialog(
                "Editar item",
                `
                <label>Nome</label>
                <input name="name" required value="${escapeAttribute(item.name)}">

                <label>Quantidade</label>
                <input name="quantity" value="${escapeAttribute(item.quantity || "")}">

                <label>Unidade</label>
                <select name="unit" required>
                    ${availableUnits.map(unit => `
                        <option value="${escapeAttribute(unit)}"
                            ${unit === currentUnit ? "selected" : ""}>
                            ${escapeHTML(unit)}
                        </option>
                    `).join("")}
                </select>

                <label>Observação</label>
                <input name="observation" value="${escapeAttribute(item.observation || "")}">
            `,
                async form => {
                    await saveListItem(
                        currentList.id,
                        item.id,
                        {
                            name: form.get("name"),
                            quantity: form.get("quantity"),
                            unit: form.get("unit"),
                            observation: form.get("observation")
                        },
                        item.revision || 1
                    );

                    await refreshItems();
                    toast("Item salvo.");
                }
            );
        }

        if (removeButton) {
            if (currentRole === "viewer") return;

            if (!confirm("Excluir este item da lista?")) return;

            await removeListItem(currentList.id, removeButton.dataset.removeItem);
            await refreshItems();
            toast("Item excluído.");
        }
    } catch (error) {
        if (error.message?.startsWith("CONFLICT:")) {
            toast("Conflito: atualize a lista e tente novamente.");
            await refreshItems();
            return;
        }

        showError(error);
    }
});

$("finish-shopping-button").addEventListener("click", async () => {
    if (currentRole === "viewer") return;

    const boughtItems = items.filter(item =>
        (statuses[item.id] || "pending") === "bought"
    );

    if (!boughtItems.length) {
        toast("Não há itens comprados para remover.");
        return;
    }

    const confirmed = confirm(
        `Deseja finalizar as compras e remover ${boughtItems.length} item(ns) marcado(s) como comprado?`
    );

    if (!confirmed) return;

    try {
        const button = $("finish-shopping-button");
        button.disabled = true;

        for (const item of boughtItems) {
            await removeListItem(currentList.id, item.id);
        }

        await refreshItems();

        toast(`${boughtItems.length} item(ns) removido(s). Compras finalizadas!`);

    } catch (error) {
        showError(error);
    } finally {
        $("finish-shopping-button").disabled = currentRole === "viewer";
    }
});

function renderMembers(members) {
    const container = $("members-container");
    if (!container || !currentList) return;

    const owner = {
        id: currentList.ownerId,
        uid: currentList.ownerId,
        email: currentList.ownerEmail ||
            (currentUser.uid === currentList.ownerId ? currentUser.email : "") ||
            "E-mail não disponível",
        role: "owner"
    };

    const allMembers = [
        owner,
        ...members.filter(member => member.uid !== currentList.ownerId)
    ];

    container.innerHTML = allMembers.map(member => {
        const isOwner = member.role === "owner";

        const roleName = isOwner
            ? "Proprietário"
            : member.role === "editor"
                ? "Pode editar"
                : "Somente visualização";

        return `
            <article class="member-card">
                <div class="member-info">
                    <strong>${escapeHTML(member.email || "E-mail não disponível")}</strong>
                    <span>${roleName}</span>
                </div>

                ${currentRole === "owner" && !isOwner ? `
                    <div class="member-actions">
                        <select data-member-role="${escapeAttribute(member.id)}">
                            <option value="viewer" ${member.role === "viewer" ? "selected" : ""}>
                                Visualizador
                            </option>
                            <option value="editor" ${member.role === "editor" ? "selected" : ""}>
                                Editor
                            </option>
                        </select>

                        <button
                            class="danger-button"
                            data-remove-member="${escapeAttribute(member.id)}">
                            Remover
                        </button>
                    </div>
                ` : ""}
            </article>
        `;
    }).join("");
}

$("members-container").addEventListener("change", async event => {
    const select = event.target.closest("[data-member-role]");
    if (!select || currentRole !== "owner") return;

    try {
        await changeMemberRole(
            currentList.id,
            select.dataset.memberRole,
            select.value
        );

        toast("Permissão atualizada.");
    } catch (error) {
        showError(error);
    }
});

$("members-container").addEventListener("click", async event => {
    const button = event.target.closest("[data-remove-member]");
    if (!button || currentRole !== "owner") return;

    if (!confirm("Deseja remover este integrante da lista?")) return;

    try {
        await removeMember(
            currentList.id,
            button.dataset.removeMember
        );

        toast("Integrante removido.");
    } catch (error) {
        showError(error);
    }
});

// --------------------------------------------------
// COMPARTILHAMENTO
// --------------------------------------------------

$("share-list-button").addEventListener("click", () => {
    if (currentRole !== "owner") return;

    showDialog(
        "Compartilhar lista",
        `
      <label>E-mail da pessoa</label>
      <input name="email" type="email" required placeholder="pessoa@email.com">

      <label>Permissão</label>
      <select name="role">
        <option value="viewer">Visualizar somente</option>
        <option value="editor">Visualizar e editar</option>
      </select>

      <p class="muted">A pessoa deverá entrar no aplicativo com esse mesmo e-mail.</p>
    `,
        async form => {
            await inviteByEmail(
                currentList.id,
                currentUser.uid,
                form.get("email"),
                form.get("role"),
                currentUser.email
            );

            toast("Convite criado.");
        }
    );
});

// --------------------------------------------------
// CONVITES RECEBIDOS
// --------------------------------------------------

function renderInvites(invites) {
    const container = $("invites-container");

    if (!invites.length) {
        container.innerHTML = `
            <div class="empty-state">
                Você não tem convites pendentes.
            </div>
        `;
        return;
    }

    container.innerHTML = invites.map(invite => `
        <article class="card">
            <div>
                <h3>${escapeHTML(invite.listName || "Lista sem nome")}</h3>
                <p>
                    Proprietário: ${escapeHTML(invite.ownerEmail || "E-mail não disponível")}
                </p>
                <p>
                    Permissão:
                    ${invite.role === "editor" ? "Editar" : "Visualizar"}
                </p>
            </div>

            <div class="card-actions">
                <button
                    class="primary-button"
                    data-accept-invite="${escapeAttribute(invite.id)}">
                    Aceitar
                </button>

                <button
                    class="danger-button"
                    data-reject-invite="${escapeAttribute(invite.id)}">
                    Recusar
                </button>
            </div>
        </article>
    `).join("");
}

$("invites-container").addEventListener("click", async event => {
    const acceptButton = event.target.closest("[data-accept-invite]");
    const rejectButton = event.target.closest("[data-reject-invite]");

    try {
        if (acceptButton) {
            await acceptInvite(
                acceptButton.dataset.acceptInvite,
                currentUser
            );

            toast("Convite aceito.");
        }

        if (rejectButton) {
            if (!confirm("Deseja recusar este convite?")) return;

            await rejectInvite(
                rejectButton.dataset.rejectInvite,
                currentUser
            );

            toast("Convite recusado.");
        }
    } catch (error) {
        showError(error);
    }
});

// --------------------------------------------------
// HISTÓRICO DE NAVEGAÇÃO
// --------------------------------------------------

function showMainScreen() {
    stopStatuses?.();
    stopStatuses = null;

    stopMembers?.();
    stopMembers = null;

    currentList = null;
    currentRole = null;
    items = [];
    statuses = {};

    $("list-screen").classList.add("hidden");
    $("main-screen").classList.remove("hidden");
}

window.addEventListener("popstate", () => {
    if (!$("list-screen").classList.contains("hidden")) {
        showMainScreen();
    }
});

// --------------------------------------------------
// INSTALAÇÃO DO PWA
// --------------------------------------------------

let deferredInstallPrompt = null;
let pwaInstallAvailable = false;

function updateInstallButton() {
    const button = $("install-button");

    if (!button) return;

    button.classList.toggle(
        "hidden",
        !pwaInstallAvailable
    );
}

// Detecta se o navegador permite instalação
window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();

    deferredInstallPrompt = event;
    pwaInstallAvailable = true;

    updateInstallButton();

    console.log("PWA disponível para instalação.");
});

// Clique no botão
$("user-area").addEventListener("click", async event => {
    const button = event.target.closest("#install-button");

    if (!button) return;

    if (!deferredInstallPrompt) {
        toast("A instalação não está disponível neste navegador.");
        return;
    }

    try {
        deferredInstallPrompt.prompt();

        const choice = await deferredInstallPrompt.userChoice;

        if (choice.outcome === "accepted") {
            toast("Aplicativo instalado!");
        }

        deferredInstallPrompt = null;
        pwaInstallAvailable = false;

        updateInstallButton();

    } catch (error) {
        console.error("Erro ao instalar PWA:", error);
    }
});

// Instalação concluída
window.addEventListener("appinstalled", () => {
    deferredInstallPrompt = null;
    pwaInstallAvailable = false;

    updateInstallButton();

    toast("Aplicativo instalado com sucesso!");
});

// --------------------------------------------------
// SERVICE WORKER
// --------------------------------------------------

if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
        navigator.serviceWorker.register("./service-worker.js")
            .catch(error => console.error("Erro no Service Worker:", error));
    });
}
