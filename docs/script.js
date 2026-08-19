window.addEventListener("load", () => {
  const STORAGE_KEY = "totp-accounts";
  const accounts = [];
  const accountList = document.getElementById("account-list");
  const accountForm = document.getElementById("account-form");
  const otpAuthUri = document.getElementById("otpauth-uri");
  const uriError = document.getElementById("uri-error");
  const offsetInput = document.getElementById("offset");
  const timeLabel = document.getElementById("time");
  const accountModal = bootstrap.Modal.getOrCreateInstance(
    document.getElementById("account-modal"),
  );
  const deleteModal = bootstrap.Modal.getOrCreateInstance(
    document.getElementById("delete-modal"),
  );
  const deleteAccountName = document.getElementById("delete-account-name");
  const copyToast = bootstrap.Toast.getOrCreateInstance(
    document.getElementById("copy-toast"),
  );
  const qrStatus = document.getElementById("qr-status");
  const qrImageInput = document.getElementById("qr-image-input");
  const qrDropZone = document.getElementById("qr-drop-zone");
  const qrCanvas = document.createElement("canvas");
  const qrContext = qrCanvas.getContext("2d", { willReadFrequently: true });
  let deleteIndex = -1;
  const R = 25;
  const LENGTH = 2 * Math.PI * R;
  const otp = new OTP();
  let lastCount = null;
  const serverSvgTemplate = document.getElementById("server-svg-template");

  function parseAccountUri(uri) {
    try {
      const parsed = new URL(uri);
      const secret = parsed.searchParams
        .get("secret")
        ?.replace(/\s/g, "")
        .toUpperCase();
      if (
        parsed.protocol !== "otpauth:" ||
        parsed.hostname !== "totp" ||
        !secret ||
        !Base32.Dec(secret)
      ) {
        return null;
      }
      const label = decodeURIComponent(parsed.pathname.slice(1));
      const separator = label.indexOf(":");
      const issuer =
        separator >= 0
          ? label.slice(0, separator)
          : parsed.searchParams.get("issuer") || "";
      const account = separator >= 0 ? label.slice(separator + 1) : label;
      return {
        uri,
        name: label || parsed.searchParams.get("issuer") || "アカウント",
        issuer,
        account: account || "アカウント",
        secret,
      };
    } catch {
      return null;
    }
  }

  function loadAccounts() {
    try {
      const savedUris = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
      if (!Array.isArray(savedUris)) return;
      savedUris.forEach((uri) => {
        if (typeof uri === "string" && parseAccountUri(uri)) {
          accounts.push({ uri });
        }
      });
    } catch (error) {
      console.warn("[LocalStorage] アカウントの読み込みに失敗しました", error);
    }
  }

  function saveAccounts() {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(accounts.map((account) => account.uri)),
      );
    } catch (error) {
      console.warn("[LocalStorage] アカウントの保存に失敗しました", error);
    }
  }

  async function copyText(text) {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    textarea.remove();
  }

  function applyQrUri(uri) {
    if (!parseAccountUri(uri)) {
      qrStatus.textContent = "otpauth形式のQRコードではありません";
      return false;
    }
    otpAuthUri.value = uri;
    otpAuthUri.classList.remove("is-invalid");
    qrStatus.textContent = "登録欄に読み込みました";
    return true;
  }

  function registerQrUri(uri) {
    if (!applyQrUri(uri)) return false;
    accounts.push({ uri });
    saveAccounts();
    renderAccounts();
    accountModal.hide();
    return true;
  }

  function renderAccounts() {
    lastCount = null;
    accountList.replaceChildren();
    accounts.forEach((account, index) => {
      const parsedAccount = parseAccountUri(account.uri);
      if (!parsedAccount) return;
      const row = document.createElement("article");
      row.className = "card shadow-sm border-0";
      row.innerHTML = `<div class="card-body d-flex align-items-center gap-3 p-3"><div class="flex-grow-1"><p class="account-name mb-1"><span class="account-issuer d-block small text-secondary"></span><span class="account-account d-block fw-semibold"></span></p><button class="account-code btn btn-link text-primary text-decoration-none text-start fs-2 mb-1 p-0 border-0 font-monospace" type="button" aria-label="認証コードをコピー">------</button></div><div class="server-icon"></div><div class="btn-group-vertical btn-group-sm flex-shrink-0" role="group" aria-label="アカウントを操作"><button class="remove-account btn btn-outline-secondary" type="button" aria-label="アカウントを削除">×</button><button class="move-account btn btn-outline-secondary" type="button" data-direction="up" aria-label="上へ">▲</button><button class="move-account btn btn-outline-secondary" type="button" data-direction="down" aria-label="下へ">▼</button></div></div>`;
      row
        .querySelector(".server-icon")
        .appendChild(
          serverSvgTemplate.content.firstElementChild.cloneNode(true),
        );
      row.querySelector(".account-issuer").textContent = parsedAccount.issuer;
      row.querySelector(".account-account").textContent = parsedAccount.account;
      row
        .querySelector(".account-code")
        .addEventListener("click", async (event) => {
          const button = event.currentTarget;
          const code = button.textContent.trim();
          if (code === "------") return;
          try {
            await copyText(code.replace(" ", ""));
            copyToast.show();
            button.title = "コピーしました";
            button.setAttribute("aria-label", "コピーしました");
            setTimeout(() => {
              button.title = "認証コードをコピー";
              button.setAttribute("aria-label", "認証コードをコピー");
            }, 1500);
          } catch {
            button.title = "コピーに失敗しました";
          }
        });
      row.querySelector(".remove-account").addEventListener("click", () => {
        deleteIndex = index;
        deleteAccountName.textContent = parsedAccount.name;
        deleteModal.show();
      });
      row.querySelector('[data-direction="up"]').disabled = index === 0;
      row.querySelector('[data-direction="down"]').disabled =
        index === accounts.length - 1;
      row.querySelectorAll(".move-account").forEach((button) => {
        button.addEventListener("click", () => {
          const nextIndex =
            index + (button.dataset.direction === "up" ? -1 : 1);
          [accounts[index], accounts[nextIndex]] = [
            accounts[nextIndex],
            accounts[index],
          ];
          saveAccounts();
          renderAccounts();
        });
      });
      accountList.appendChild(row);
    });
    updateCodes();
  }

  async function decodeQrImage(file) {
    if (typeof jsQR !== "function") {
      console.warn("[QR画像] jsQRを読み込めませんでした");
      qrStatus.textContent = "QR読み込みライブラリを読み込めませんでした";
      return;
    }
    if (!file?.type.startsWith("image/")) {
      console.warn("[QR画像] 画像ファイルではありません");
      qrStatus.textContent = "画像ファイルを選択してください";
      return;
    }
    let bitmap;
    try {
      qrStatus.textContent = "画像を解析中...";
      bitmap = await createImageBitmap(file);
      qrCanvas.width = bitmap.width;
      qrCanvas.height = bitmap.height;
      qrContext.drawImage(bitmap, 0, 0, qrCanvas.width, qrCanvas.height);
      const imageData = qrContext.getImageData(
        0,
        0,
        qrCanvas.width,
        qrCanvas.height,
      );
      const result = jsQR(imageData.data, qrCanvas.width, qrCanvas.height);
      const uri = result?.data;
      if (!uri) {
        console.warn("[QR画像] QRコードを検出できませんでした");
        qrStatus.textContent = "画像からQRコードを読み取れませんでした";
        return;
      }
      if (!registerQrUri(uri)) {
        console.warn("[QR画像] otpauth URIではないため登録しませんでした");
      }
    } catch (error) {
      console.error("[QR画像] 画像QRの解析に失敗しました", {
        name: error?.name,
        message: error?.message,
        elapsedMs: Math.round(performance.now() - startedAt),
      });
      qrStatus.textContent = "画像QRの読み込みに失敗しました";
    } finally {
      bitmap?.close();
    }
  }

  async function updateCodes() {
    const offset = Number(offsetInput.value) || 0;
    const now = Math.floor(Date.now() / 1000) + offset;
    const remaining = 30 - (now % 30);
    const count = Math.floor((now - otp.T0) / otp.X);
    const rows = accountList.querySelectorAll(".card");
    rows.forEach((row) => {
      const progressLabel = row.querySelector(".progress-label");
      const progressCircle = row.querySelector(".progress-circle");
      if (!progressLabel || !progressCircle) return;
      progressLabel.textContent = remaining;
      progressCircle.style.strokeDashoffset = LENGTH * (1 - remaining / 30);
    });
    if (count === lastCount) return;
    lastCount = count;
    for (let index = 0; index < accounts.length; index++) {
      const parsedAccount = parseAccountUri(accounts[index].uri);
      if (!parsedAccount) continue;
      const code = await otp.totp(Base32.Dec(parsedAccount.secret), now);
      if (!rows[index]) continue;
      rows[index].querySelector(".account-code").textContent =
        `${code.slice(0, 3)} ${code.slice(3)}`;
    }
  }

  function updateClock() {
    const offset = Number(offsetInput.value) || 0;
    timeLabel.textContent = new Date(Date.now() + offset * 1000).toLocaleString(
      "ja-JP",
    );
  }

  accountForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const uri = otpAuthUri.value.trim();
    if (!parseAccountUri(uri)) {
      otpAuthUri.classList.add("is-invalid");
      return;
    }
    accounts.push({ uri });
    saveAccounts();
    otpAuthUri.value = "";
    otpAuthUri.classList.remove("is-invalid");
    renderAccounts();
    accountModal.hide();
  });

  document.getElementById("add-account").addEventListener("click", () => {
    otpAuthUri.value = "";
    otpAuthUri.classList.remove("is-invalid");
    accountModal.show();
  });
  document.getElementById("clear-form").addEventListener("click", () => {
    otpAuthUri.value = "";
    otpAuthUri.classList.remove("is-invalid");
    otpAuthUri.focus();
  });
  qrDropZone.addEventListener("click", () => qrImageInput.click());
  qrImageInput.addEventListener("change", () => {
    decodeQrImage(qrImageInput.files[0]);
    qrImageInput.value = "";
  });
  qrDropZone.addEventListener("dragover", (event) => {
    event.preventDefault();
    qrDropZone.classList.add("bg-primary-subtle");
  });
  qrDropZone.addEventListener("dragleave", () => {
    qrDropZone.classList.remove("bg-primary-subtle");
  });
  qrDropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    qrDropZone.classList.remove("bg-primary-subtle");
    decodeQrImage(event.dataTransfer.files[0]);
  });
  otpAuthUri.addEventListener("input", () =>
    otpAuthUri.classList.remove("is-invalid"),
  );
  document.getElementById("confirm-delete").addEventListener("click", () => {
    if (deleteIndex < 0) return;
    accounts.splice(deleteIndex, 1);
    deleteIndex = -1;
    saveAccounts();
    renderAccounts();
    deleteModal.hide();
  });
  offsetInput.addEventListener("change", updateCodes);
  loadAccounts();
  renderAccounts();
  updateClock();
  setInterval(() => {
    updateCodes();
    updateClock();
  }, 500);
});
