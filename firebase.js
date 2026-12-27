
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
    getFirestore,
    collection,
    collectionGroup,
    doc,
    addDoc,
    getDoc,
    getDocs,
    setDoc,
    updateDoc,
    deleteDoc,
    query,
    where,
    onSnapshot,
    serverTimestamp,
    runTransaction
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// COLOQUE AQUI AS CONFIGURAÇÕES DO SEU FIREBASE
const firebaseConfig = {
    apiKey: "AIzaSyDsrtgIsu2RKWsXAKI-AQJtfSCmslJclBc",
    authDomain: "shoppinglist-e8d74.firebaseapp.com",
    projectId: "shoppinglist-e8d74",
    storageBucket: "shoppinglist-e8d74.firebasestorage.app",
    messagingSenderId: "79206519074",
    appId: "1:79206519074:web:160a05d822c1d26698d57b",
    measurementId: "G-QP39NF98SF"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);

const googleProvider = new GoogleAuthProvider();

export function loginGoogle() {
    return signInWithPopup(auth, googleProvider);
}

export function logout() {
    return signOut(auth);
}

export function observeAuth(callback) {
    return onAuthStateChanged(auth, callback);
}

// --------------------------------------------------
// CAMINHOS DO FIRESTORE
// --------------------------------------------------

const userProducts = uid =>
    collection(db, "users", uid, "products");

const listItems = listId =>
    collection(db, "lists", listId, "items");

const itemStatuses = listId =>
    collection(db, "lists", listId, "itemStatuses");

const listMembers = listId =>
    collection(db, "lists", listId, "members");

// --------------------------------------------------
// PRODUTOS DO CATÁLOGO PESSOAL
// --------------------------------------------------

export async function createProduct(uid, data) {
    return addDoc(userProducts(uid), {
        name: data.name.trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    });
}

export function watchProducts(uid, callback) {
    return onSnapshot(
        userProducts(uid),
        snapshot => {
            callback(snapshot.docs.map(item => ({
                id: item.id,
                ...item.data()
            })));
        }
    );
}

export async function updateProduct(uid, productId, data) {
    const productRef = doc(db, "users", uid, "products", productId);

    return updateDoc(productRef, {
        name: data.name.trim(),
        updatedAt: serverTimestamp()
    });
}

export async function deleteProduct(uid, productId) {
    return deleteDoc(doc(db, "users", uid, "products", productId));
}

// --------------------------------------------------
// LISTAS
// --------------------------------------------------

export async function createList(uid, name, ownerEmail) {
    return addDoc(collection(db, "lists"), {
        ownerId: uid,
        ownerEmail: (ownerEmail || "").toLowerCase(),
        name: name.trim(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
    });
}

export function watchMyLists(uid, callback, onError = console.error) {
    let owned = [];
    let shared = [];

    function publish() {
        const combined = [...owned, ...shared];
        const unique = [...new Map(
            combined.map(item => [item.id, item])
        ).values()];

        callback(unique);
    }

    const ownedQuery = query(
        collection(db, "lists"),
        where("ownerId", "==", uid)
    );

    const stopOwned = onSnapshot(
        ownedQuery,
        snapshot => {
            owned = snapshot.docs.map(d => ({
                id: d.id,
                ...d.data(),
                role: "owner"
            }));

            publish();
        },
        error => onError(error)
    );

    const stopShared = watchMemberships(
        uid,
        async memberships => {
            try {
                const results = await Promise.all(
                    memberships.map(async member => {
                        const listSnap = await getDoc(
                            doc(db, "lists", member.listId)
                        );

                        if (!listSnap.exists()) return null;

                        return {
                            id: listSnap.id,
                            ...listSnap.data(),
                            role: member.role
                        };
                    })
                );

                shared = results.filter(Boolean);
                publish();
            } catch (error) {
                onError(error);
            }
        },
        onError
    );

    return () => {
        stopOwned();
        stopShared();
    };
}

export async function getList(listId) {
    const snapshot = await getDoc(doc(db, "lists", listId));

    if (!snapshot.exists()) {
        throw new Error("Lista não encontrada.");
    }

    return { id: snapshot.id, ...snapshot.data() };
}

// --------------------------------------------------
// MEMBROS E PERMISSÕES
// --------------------------------------------------

export async function updateListOwnerEmail(listId, email) {
    return updateDoc(doc(db, "lists", listId), {
        ownerEmail: email.toLowerCase()
    });
}

export async function leaveList(listId) {
    const user = auth.currentUser;

    if (!user) {
        throw new Error("Usuário não autenticado.");
    }

    const listRef = doc(db, "lists", listId);
    const listSnapshot = await getDoc(listRef);

    if (!listSnapshot.exists()) {
        throw new Error("Lista não encontrada.");
    }

    if (listSnapshot.data().ownerId === user.uid) {
        throw new Error("O proprietário não pode sair da própria lista.");
    }

    await deleteDoc(doc(db, "lists", listId, "members", user.uid));
}

export function watchMemberships(uid, callback, onError = console.error) {
    const q = query(
        collectionGroup(db, "members"),
        where("uid", "==", uid)
    );

    return onSnapshot(
        q,
        snapshot => {
            callback(snapshot.docs.map(d => ({
                id: d.id,
                listId: d.ref.parent.parent.id,
                ...d.data()
            })));
        },
        error => onError(error)
    );
}

export function watchMembers(listId, callback, onError = console.error) {
    return onSnapshot(
        listMembers(listId),
        snapshot => {
            callback(snapshot.docs.map(d => ({
                id: d.id,
                ...d.data()
            })));
        },
        error => onError(error)
    );
}

export async function inviteByEmail(listId, ownerId, email, role, ownerEmail) {
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail || !normalizedEmail.includes("@")) {
        throw new Error("Informe um e-mail válido.");
    }

    if (!["viewer", "editor"].includes(role)) {
        throw new Error("Permissão inválida.");
    }

    const listSnapshot = await getDoc(doc(db, "lists", listId));

    if (!listSnapshot.exists()) {
        throw new Error("Lista não encontrada.");
    }

    const listData = listSnapshot.data();
    const inviteRef = doc(collection(db, "listInvites"));

    await setDoc(inviteRef, {
        listId,
        listName: listData.name || "Lista sem nome",
        ownerId,
        ownerEmail: (ownerEmail || listData.ownerEmail || "").toLowerCase(),
        email: normalizedEmail,
        role,
        status: "pending",
        createdAt: serverTimestamp()
    });

    return inviteRef.id;
}

export function watchMyInvites(email, callback, onError = console.error) {
    const q = query(
        collection(db, "listInvites"),
        where("email", "==", email.toLowerCase()),
        where("status", "==", "pending")
    );

    return onSnapshot(
        q,
        snapshot => {
            callback(snapshot.docs.map(d => ({
                id: d.id,
                ...d.data()
            })));
        },
        error => onError(error)
    );
}

export async function acceptInvite(inviteId, user) {
    const inviteRef = doc(db, "listInvites", inviteId);

    await runTransaction(db, async transaction => {
        const inviteSnap = await transaction.get(inviteRef);

        if (!inviteSnap.exists()) {
            throw new Error("Convite não encontrado.");
        }

        const invite = inviteSnap.data();

        if (invite.status !== "pending") {
            throw new Error("Este convite não está mais disponível.");
        }

        if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
            throw new Error("Este convite pertence a outro e-mail.");
        }

        const memberRef = doc(
            db,
            "lists",
            invite.listId,
            "members",
            user.uid
        );

        transaction.set(memberRef, {
            uid: user.uid,
            email: user.email.toLowerCase(),
            role: invite.role,
            inviteId: inviteId,
            joinedAt: serverTimestamp()
        });

        transaction.update(inviteRef, {
            status: "accepted",
            acceptedBy: user.uid,
            acceptedAt: serverTimestamp()
        });
    });
}

export async function rejectInvite(inviteId, user) {
    const inviteRef = doc(db, "listInvites", inviteId);

    await runTransaction(db, async transaction => {
        const inviteSnap = await transaction.get(inviteRef);

        if (!inviteSnap.exists()) {
            throw new Error("Convite não encontrado.");
        }

        const invite = inviteSnap.data();

        if (invite.status !== "pending") {
            throw new Error("Este convite não está mais disponível.");
        }

        if (invite.email.toLowerCase() !== user.email.toLowerCase()) {
            throw new Error("Este convite pertence a outro e-mail.");
        }

        transaction.update(inviteRef, {
            status: "rejected",
            rejectedBy: user.uid,
            rejectedAt: serverTimestamp()
        });
    });
}

export async function changeMemberRole(listId, memberId, role) {
    if (!["viewer", "editor"].includes(role)) {
        throw new Error("Permissão inválida.");
    }

    return updateDoc(
        doc(db, "lists", listId, "members", memberId),
        { role }
    );
}

export async function removeMember(listId, memberId) {
    return deleteDoc(doc(db, "lists", listId, "members", memberId));
}

// --------------------------------------------------
// ITENS DA LISTA
// --------------------------------------------------

export async function addListItem(listId, data) {
    const itemRef = await addDoc(listItems(listId), {
        name: data.name.trim(),
        productId: data.productId || null,
        unit: data.unit,
        quantity: data.quantity || "",
        observation: data.observation || "",
        revision: 1,
        updatedAt: serverTimestamp()
    });

    await setDoc(doc(itemStatuses(listId), itemRef.id), {
        status: "pending",
        updatedAt: serverTimestamp()
    });

    return itemRef.id;
}

export async function getListItems(listId) {
    const snapshot = await getDocs(listItems(listId));

    return snapshot.docs.map(d => ({
        id: d.id,
        ...d.data()
    }));
}

export function watchItemStatuses(listId, callback) {
    return onSnapshot(itemStatuses(listId), snapshot => {
        const statuses = {};

        snapshot.docs.forEach(d => {
            statuses[d.id] = d.data().status;
        });

        callback(statuses);
    });
}

export async function changeItemStatus(listId, itemId, status) {
    if (!["pending", "bought", "missing"].includes(status)) {
        throw new Error("Status inválido.");
    }

    return setDoc(
        doc(db, "lists", listId, "itemStatuses", itemId),
        {
            status,
            updatedAt: serverTimestamp()
        },
        { merge: true }
    );
}

export async function saveListItem(listId, itemId, data, expectedRevision) {
    const itemRef = doc(db, "lists", listId, "items", itemId);

    return runTransaction(db, async transaction => {
        const snapshot = await transaction.get(itemRef);

        if (!snapshot.exists()) {
            throw new Error("Este item não existe mais.");
        }

        const currentRevision = snapshot.data().revision || 1;

        if (currentRevision !== expectedRevision) {
            throw new Error(
                "CONFLICT: outra pessoa alterou este item. Atualize a lista antes de salvar."
            );
        }

        transaction.update(itemRef, {
            name: data.name.trim(),
            quantity: data.quantity || "",
            unit: data.unit,
            observation: data.observation || "",
            revision: currentRevision + 1,
            updatedAt: serverTimestamp()
        });
    });
}

export async function removeListItem(listId, itemId) {
    await deleteDoc(doc(db, "lists", listId, "items", itemId));

    await deleteDoc(doc(db, "lists", listId, "itemStatuses", itemId));
}
