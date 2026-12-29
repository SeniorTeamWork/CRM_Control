import { nextDocumentNumber } from "../data/documentNumbers";
import SalesProductFilter from "../components/SalesProductFilter";
import { normalizeProductText, saleMatchesProduct } from "../data/salesProductFilter";
import { smartSearchScore } from "../data/smartSearch";
import "./Sales.css";
import { resolveReceivingCard } from "../data/directorCards";
import ReceivingCardSelect from "../components/ReceivingCardSelect";
import ReceiptPaymentDetails from "../components/ReceiptPaymentDetails";
import ProductQuickAddModal from "../components/ProductQuickAddModal";
import { useTenantCompanyName } from "../data/tenantBrand";
import Modal from "../components/Modal";
import {
  POS_DRAFT_KEY,
  readPosDraft,
  cartKeyFor,
  createAddressId,
  phoneDigits,
  getDefaultDebtDueDate,
} from "./posHelpers";
import { PaymentSuccessAnimation } from './PosPaymentPanel';
import { CartPanelContent } from './PosCartPanel';
import { translateText as tx } from "../locales/translateText";
import { useLanguage as useUILanguage, useLanguage } from "../context/LanguageContext";
import { createPortal } from "react-dom";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./POS.css";
import "./POSTheme.css";
import {
  FiBookmark,
  FiSearch,
  FiShoppingCart,
  FiUser,
  FiAlertTriangle,
  FiPrinter,
  FiX,
  FiFileText,
} from "react-icons/fi";
import { useToast } from "../context/ToastContext";
import checkAnimationSound from "../assets/check animation sound.m4a";

import { formatCurrency, getCurrencySettings, getStoredUsdRate, moneyInputValue, toBaseMoney } from "../data/currency";
import LocalUsdRateDialog from "../components/LocalUsdRateDialog";
import BrandMark from "../components/BrandMark";
import { getSaleA4AutoPrint, printSaleA4, setSaleA4AutoPrint } from "../data/saleA4";
import { downloadCartPdf } from "../data/cartPrint";
import { cartTotals, makeCustomTotal } from "../data/cartTotals";
import { uniqueProductCount } from "../data/productCounts";
import { defectReservationKey, readOrders, removeOrder, reservedQuantitiesByCondition as readReservedQuantitiesByCondition } from "../data/ordersStore";
import { deleteSaleDraft, readSavedSaleDrafts } from "../data/savedSaleDrafts";
import { saveDebtPayment } from "../data/debtPayments";
import { getData, removeData, setData } from "../supabase/db";
import { getProducts, saveProducts } from "../supabase/bolimlar/mahsulotlar";
import { getSuppliers } from "../supabase/bolimlar/taminotchilar";
const formatUzPhone = (phone) => {
  const digits = String(phone || "").replace(/\D/g, "").slice(-9);
  return [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 7), digits.slice(7, 9)].filter(Boolean).join(" ");
};
const todayForDateInput = () => {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
};

const isPartiallyWorkingDefect = (defect) => String(defect?.status || "").trim().toLocaleLowerCase("uz-UZ").startsWith("qisman ishlaydi");
const partialWorkingQuantity = (product) => (Array.isArray(product?.defects) ? product.defects : [])
  .filter(isPartiallyWorkingDefect)
  .reduce((sum, defect) => sum + Math.max(0, Number(defect.quantity) || 0), 0);
const actualDefectiveStock = (product) => Math.max(0, Number(product?.defectiveStock || 0) - partialWorkingQuantity(product));

const defectSaleRows = (product) => {
  const defects = Array.isArray(product?.defects) ? product.defects : [];
  const rows = defects.filter((defect) => !isPartiallyWorkingDefect(defect)).map((defect, index) => ({
    ...product,
    defectId: String(defect.id || `${product.id}-defect-${index}`),
    defectLotQuantity: Math.max(0, Number(defect.quantity) || 0),
    defectStatus: "Brak",
    defectReason: defect.reason || "",
    defectPrice: Number(defect.salePrice ?? defect.sellingPrice ?? product.defectSalePrice ?? product.defectPrice ?? defect.unitPrice ?? defect.price ?? product.price ?? product.cost ?? 0),
    defectCost: Number(defect.unitPrice ?? defect.price ?? product.defectUnitPrice ?? product.cost ?? 0),
  })).filter((row) => row.defectLotQuantity > 0);
  const recordedQuantity = defects.reduce((sum, defect) => sum + Math.max(0, Number(defect.quantity) || 0), 0);
  const unrecordedQuantity = Math.max(0, Number(product?.defectiveStock || 0) - recordedQuantity);
  if (unrecordedQuantity > 0) rows.push({
    ...product,
    defectId: `${product.id}-defect-unrecorded`,
    defectLotQuantity: unrecordedQuantity,
    defectStatus: "Brak",
    defectReason: "",
    defectPrice: Number(product.defectSalePrice ?? product.defectPrice ?? product.price ?? product.cost ?? 0),
    defectCost: Number(product.defectUnitPrice ?? product.cost ?? 0),
  });
  return rows;
};

const defectQuantityById = (product, defectId) => defectSaleRows(product).find((row) => row.defectId === String(defectId))?.defectLotQuantity || 0;
const posCartKeyFor = (productId, addressId, defectId) => `${cartKeyFor(productId, addressId)}${defectId ? `::brak:${defectId}` : ""}`;

const capitalizeCustomerName = (name) => String(name || "").trim().replace(/\s+/g, " ").split(" ").map((word) => word ? word[0].toLocaleUpperCase("uz-UZ") + word.slice(1).toLocaleLowerCase("uz-UZ") : "").join(" ");

const readPosCustomerSuggestions = (activeCustomerKey, activeSalesKey, query, selectedPhone) => {
  const normalizedQuery = String(query || "").trim().toLocaleLowerCase("uz-UZ");
  if (!normalizedQuery) return [];
  const queryPhone = phoneDigits(query);
  const records = [];
  [...new Set([activeCustomerKey, "crm_customers", "crm_additional_pos_customers"])].forEach((key) => {
    if (!key) return;
    try {
      const saved = getData(key, []);
      if (Array.isArray(saved)) records.push(...saved);
    } catch {}
  });
  [...new Set([activeSalesKey, "crm_sales", "crm_additional_pos_sales"])].forEach((key) => {
    if (!key) return;
    try {
      const saved = getData(key, []);
      if (Array.isArray(saved)) records.push(...saved);
    } catch {}
  });
  const unique = new Map();
  records.forEach((record) => {
    const name = String(record?.name || record?.customerName || record?.customer || record?.mijoz_ismi || record?.ism || "").trim();
    if (!name) return;
    const phone = phoneDigits(record?.phone || record?.customerPhone || record?.mijoz_telefon || record?.telefon);
    const normalizedName = name.toLocaleLowerCase("uz-UZ");
    const score = Math.max(smartSearchScore(query, [name]), queryPhone.length >= 3 && phone.includes(queryPhone) ? 70 : 0);
    if (!score) return;
    if (normalizedName === normalizedQuery && (!phone || phone === phoneDigits(selectedPhone))) return;
    const key = phone || normalizedName;
    const existing = unique.get(key);
    if (!existing || existing.score < score) unique.set(key, { name: capitalizeCustomerName(name), phone, score });
  });
  const matches = [...unique.values()];
  return matches.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, "uz", { sensitivity: "base" })).slice(0, 8).map(({ score, ...item }) => item);
};
export default function POS({ saleCurrency = null, tabUsdRate = 0, onSaleCurrencyChange, cartWindowOpen = false, onCartWindowChange, draftKey = POS_DRAFT_KEY, onDraftChange, onBusyChange, onSaveSaleDraft, onSaleComplete, saveDraftActionRef, hideSaveDraftButton = false, draftOpenedAt, sourceSaleDraftId = null, salesStorageKey = "crm_sales", customerStorageKey = "crm_customers", salesDocumentType = "sales", currentUser = null, orderMode = false, headingText, initialOrderDraft = null, reservationOrderId = null, onSaveOrder, saveOrderActionRef, onOrderSaveAvailabilityChange, onOrderSaleComplete, onSaleActionComplete, saleSection = "", saleSectionLabel = null, initialDefectItem = null, onDefectSaleStarted }) {
  useUILanguage();
  const companyName = useTenantCompanyName();
  const { t } = useLanguage();
  const { success, warning } = useToast();
  const draftData = initialOrderDraft || readPosDraft(draftKey);
  const [activeReservationOrderId, setActiveReservationOrderId] = useState(() => reservationOrderId || draftData.sourceOrderId || null);
  const activeReservedOrder = activeReservationOrderId ? readOrders().find((order) => String(order.id) === String(activeReservationOrderId) && order.status === "reserved") || null : null;
  const previouslyPaidAmount = Number(activeReservedOrder?.advancePayment || 0);
  const previousDefectModeRef = useRef(normalizeProductText(saleSection) === "brak");

  const text = (key, fallback) =>
    t ? t(`pos.${key}`, fallback) : fallback;
  const isDefectSale = normalizeProductText(saleSection) === "brak";

  /* =====================================================
     PRODUCTS
  ===================================================== */

  const [productList, setProductList] = useState(() => {
    // Mahsulotlar Supabase'dagi "mahsulotlar" jadvalidan (bolimlar/mahsulotlar.js)
    const saved = getProducts(null);
    return Array.isArray(saved) ? saved : [];
  });
  const [reservedStock, setReservedStock] = useState(() => readReservedQuantitiesByCondition(activeReservationOrderId));

  const [categoryFilter, setCategoryFilter] = useState({ category: "", product: null, query: "" });
  useEffect(() => { const refresh = () => { try { const products = getProducts(); if (Array.isArray(products)) setProductList(products); } catch {} }; window.addEventListener("crm-products-updated", refresh); window.addEventListener("storage", refresh); return () => { window.removeEventListener("crm-products-updated", refresh); window.removeEventListener("storage", refresh); }; }, []);
  useEffect(() => { const refresh = () => setReservedStock(readReservedQuantitiesByCondition(activeReservationOrderId)); refresh(); window.addEventListener("crm-orders-updated", refresh); window.addEventListener("storage", refresh); return () => { window.removeEventListener("crm-orders-updated", refresh); window.removeEventListener("storage", refresh); }; }, [activeReservationOrderId]);
  const [search, setSearch] = useState("");
  const [quickAddProduct, setQuickAddProduct] = useState(null);
  const [quickAddQuantity, setQuickAddQuantity] = useState("1");
  const [quickAddInitialDefectId, setQuickAddInitialDefectId] = useState(null);
  const [saleRateDialogOpen, setSaleRateDialogOpen] = useState(false);
  const saleRateOriginRef = useRef(null);
  const [suppliers] = useState(() => {
    try {
      const saved = getSuppliers(null);
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  });
  const [selectedProductSelect] =
    useState("");
  const productsGridRef = useRef(null);
  // POS ko'rinishi:
  //  - kompyuterda har doim 3 ustun (mahsulotlar | savatcha | buyurtma) — brauzer masshtabi (Ctrl +)
  //    oshirilsa ham saqlanadi; joy yetmasa ustunlar siqilmaydi, sahifa yonga suriladi;
  //  - pastdagi ko'k "Savatcha" tugmasi faqat telefon/planshetda yoki oynaning o'zi tor bo'lsa chiqadi.
  // Masshtabni oyna torligidan ajratish uchun window.outerWidth ishlatiladi: u Ctrl + bilan o'zgarmaydi.
  const POS_WIDE_MIN = 940, POS_PHONE_WINDOW = 900;
  const isTouchDevice = () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const isPhoneWindow = () => (window.outerWidth || window.innerWidth) < POS_PHONE_WINDOW;
  const posContainerRef = useRef(null);
  const [compactCart, setCompactCart] = useState(() => isPhoneWindow() || (isTouchDevice() && window.innerWidth < 1100));
  const compactRef = useRef(compactCart);
  const cartToggleRef = useRef(null);
  const cartWindowBodyRef = useRef(null);

  useLayoutEffect(() => {
    const element = posContainerRef.current;
    if (!element) return undefined;
    const measure = () => {
      const width = element.getBoundingClientRect().width;
      if (!width) return;
      const narrow = width < (compactRef.current ? POS_WIDE_MIN + 40 : POS_WIDE_MIN);
      const nextCompact = isPhoneWindow() || (narrow && isTouchDevice());
      if (nextCompact === compactRef.current) return;
      compactRef.current = nextCompact;
      setCompactCart(nextCompact);
      if (!nextCompact) onCartWindowChange?.(false);
    };
    measure();
    const touchQuery = window.matchMedia?.("(pointer: coarse)");
    touchQuery?.addEventListener?.("change", measure);
    window.addEventListener("resize", measure);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(element);
    return () => { observer?.disconnect(); window.removeEventListener("resize", measure); touchQuery?.removeEventListener?.("change", measure); };
  }, [onCartWindowChange]);

  useLayoutEffect(() => {
    if (productsGridRef.current) productsGridRef.current.scrollTop = 0;
  }, [search, selectedProductSelect, productList.length, isDefectSale]);

  /* =====================================================
     CART
  ===================================================== */
  const reservedDefectQuantity = (productId, defectId, reservations = reservedStock) => {
    const id = String(productId), lots = reservations.defectiveLots || {};
    const matchingLotQuantity = Number(lots[defectReservationKey(id, defectId)] || 0);
    const trackedLotQuantity = Object.entries(lots).filter(([key]) => key.startsWith(`${id}::`)).reduce((sum, [, quantity]) => sum + Number(quantity || 0), 0);
    const unassignedQuantity = Math.max(0, Number(reservations.defective?.[id] || 0) - trackedLotQuantity);
    return matchingLotQuantity + unassignedQuantity;
  };
  const availableDefectStock = (product, defectId, reservations = reservedStock) => Math.max(0, defectQuantityById(product, defectId) - reservedDefectQuantity(product?.id, defectId, reservations));
  const availableStock = (product) => product?.defectId || isDefectSale
    ? availableDefectStock(product, product.defectId)
    : Math.max(0, Number(product?.stock || 0) - actualDefectiveStock(product) - Number(reservedStock.good?.[String(product?.id)] || 0));
  // Sotuvda yaroqli tovarni ombordagi qoldiqdan ko'p sotish mumkin: yetmagan qismi qo'shnidan olinadi
  // va "Qarzdagi tovar" bo'limiga yoziladi. Buyurtma (band qilish) va brak sotuvida cheklov saqlanadi.
  const allowBorrow = !orderMode;
  const ownAvailableStock = (product, reservations) => Math.max(0, Number(product?.stock || 0) - actualDefectiveStock(product) - Number(reservations?.good?.[String(product?.id)] || 0));
  const findInsufficientCartItem = (items, products, reservations, borrow = false) => {
    const requested = new Map();
    items.forEach((item) => {
      const defective = Boolean(item.isDefectSale || item.defectId), key = JSON.stringify([defective ? "defective" : "good", String(item.id), defective ? String(item.defectId || "") : ""]);
      const entry = requested.get(key) || { ...item, defective, requested: 0 };
      entry.requested += Number(item.qty || 0);
      requested.set(key, entry);
    });
    return [...requested.values()].find((item) => {
      if (borrow && !item.defective) return false;
      const product = products.find((entry) => String(entry.id) === String(item.id));
      const available = item.defective
        ? availableDefectStock(product, item.defectId, reservations)
        : Math.max(0, Number(product?.stock || 0) - actualDefectiveStock(product) - Number(reservations.good?.[String(item.id)] || 0));
      return item.requested > available;
    });
  };

  const [cart, setCart] = useState(() => {
    const saved = draftData.cart;
    if (!Array.isArray(saved)) return [];
    return isDefectSale ? saved.filter((item) => Boolean(item.isDefectSale && item.defectId)) : saved;
  });
  const cartProductCount = uniqueProductCount(cart);
  const consumedDefectItemKeyRef = useRef(null);
  useEffect(() => {
    if (!initialDefectItem) {
      consumedDefectItemKeyRef.current = null;
      return;
    }
    const defectId = String(initialDefectItem.defectId || "");
    const product = productList.find((item) => String(item.id) === String(initialDefectItem.productId));
    const requestKey = `${initialDefectItem.productId}::${defectId}`;
    if (!defectId || !product || consumedDefectItemKeyRef.current === requestKey) return;
    consumedDefectItemKeyRef.current = requestKey;
    setQuickAddProduct(product);
    // Braklar ro'yxatidan sotuvga o'tilganda oddiy mahsulot miqdori nol bo'lsin;
    // modal faqat tanlangan brakni savatga qo'shadi.
    setQuickAddQuantity("0");
    setQuickAddInitialDefectId(defectId);
    onDefectSaleStarted?.();
  }, [initialDefectItem, onDefectSaleStarted, productList]);

  const [draftPickerOpen, setDraftPickerOpen] = useState(false);
  const [mergedDraftIds, setMergedDraftIds] = useState(() => (Array.isArray(draftData.mergedDraftIds) ? draftData.mergedDraftIds : []));
  const [savedDrafts, setSavedDrafts] = useState(readSavedSaleDrafts);
  useEffect(() => {
    const refresh = () => setSavedDrafts(readSavedSaleDrafts());
    window.addEventListener("crm-saved-sale-drafts-updated", refresh);
    window.addEventListener("storage", refresh);
    return () => { window.removeEventListener("crm-saved-sale-drafts-updated", refresh); window.removeEventListener("storage", refresh); };
  }, []);

  const [globalDiscount, setGlobalDiscount] =
    useState(() => Number(draftData.globalDiscount) || 0);
  // Sotuvchi "To'lov" summasini bosib o'zi yozgan yakuniy narx (null — savatchadan hisoblanadi).
  const [customTotal, setCustomTotal] = useState(() => draftData.customTotal || null);
  useEffect(() => {
    if (previousDefectModeRef.current === isDefectSale) return;
    previousDefectModeRef.current = isDefectSale;
    setCart([]);
    setGlobalDiscount(0);
    setCategoryFilter({ category: "", product: null, query: "" });
    setSearch("");
    setQuickAddProduct(null);
    setQuickAddInitialDefectId(null);
  }, [isDefectSale]);

  /* =====================================================
     CUSTOMER
  ===================================================== */

  const [customerName, setCustomerName] =
    useState(() => capitalizeCustomerName(draftData.customerName || ""));

  const [customerPhone, setCustomerPhone] =
    useState(() => phoneDigits(draftData.customerPhone || ""));

  const [customerError, setCustomerError] =
    useState("");
  // "Band qilish" bosilganda to'ldirilmagan maydonlar qizil bo'ladi; maydon o'zgartirilsa belgi olinadi.
  const [customerFieldErrors, setCustomerFieldErrors] = useState({ name: false, phone: false });
  useEffect(() => { setCustomerFieldErrors((current) => (current.name ? { ...current, name: false } : current)); }, [customerName]);
  useEffect(() => { setCustomerFieldErrors((current) => (current.phone ? { ...current, phone: false } : current)); }, [customerPhone]);

  const [deliveryAddress, setDeliveryAddress] = useState(() => draftData.deliveryAddress || "");
  const [addresses, setAddresses] = useState(() => {
    const saved = draftData.addresses;
    return Array.isArray(saved) ? saved.map((address) => ({ ...address, deliveryDate: address.deliveryDate ?? todayForDateInput() })) : [];
  });
  const [deliveryDate, setDeliveryDate] = useState(() => draftData.deliveryDate ?? draftData.addresses?.[0]?.deliveryDate ?? todayForDateInput());
  const [deliveryDateSelected, setDeliveryDateSelected] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState(() => draftData.selectedAddressId || draftData.addresses?.[0]?.id || null);
  const [addressConfirmed, setAddressConfirmed] = useState(() => Boolean(draftData.addressConfirmed));
  const [addressError, setAddressError] = useState("");

  const [paymentOpen, setPaymentOpen] = useState(false);
  // Ism va telefon kiritilmagan oddiy sotuv: to'lov paneli qisqa ko'rinishda (qarzsiz) ochiladi, mijoz "Ismsiz" deb saqlanadi.
  const anonymousSale = !customerName.trim() && !String(customerPhone || "").trim() && !orderMode && !activeReservationOrderId;
  const [saveDraftOpen, setSaveDraftOpen] = useState(false);
  const [reserveConfirmOpen, setReserveConfirmOpen] = useState(false);
  const [advancePayment, setAdvancePayment] = useState(() => initialOrderDraft?.advancePayment ? String(initialOrderDraft.advancePayment) : "");
  const [advancePaymentMethod, setAdvancePaymentMethod] = useState(() => initialOrderDraft?.advancePaymentMethod || "");
  const [selectedAdvanceCardId, setSelectedAdvanceCardId] = useState(() => initialOrderDraft?.advanceReceivingCard?.id || "");
  useEffect(() => {
    if (compactCart) cartWindowBodyRef.current?.scrollTo({ top: 0 });
  }, [paymentOpen, compactCart]);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const [selectedCardId, setSelectedCardId] = useState("");
  const [completedSale, setCompletedSale] = useState(null);
  const [debtDueDate, setDebtDueDate] = useState(getDefaultDebtDueDate);
  const [paymentError, setPaymentError] = useState("");
  const [paymentComplete, setPaymentComplete] = useState(false);
  const [showPaymentAnimation, setShowPaymentAnimation] = useState(false);
  const [paidAmount, setPaidAmount] = useState(0);
  const paymentTimerRef = useRef(null);
  const paymentSoundRef = useRef(null);
  const paymentSubmittingRef = useRef(false);

  useEffect(() => {
    try {
      if (orderMode) return;
      if (paymentComplete) {
        removeData(draftKey);
      } else {
        setData(draftKey, {
          cart, globalDiscount, customTotal, customerName, customerPhone,
          deliveryAddress, addresses, deliveryDate, selectedAddressId, addressConfirmed,
          sourceOrderId: activeReservationOrderId, mergedDraftIds,
        });
      }
    } catch { /* The sale can still be completed if browser storage is full. */ }
  },[cart, globalDiscount, customTotal, customerName, customerPhone, deliveryAddress,
    addresses, deliveryDate, selectedAddressId, addressConfirmed, paymentComplete, draftKey, orderMode, activeReservationOrderId, mergedDraftIds]);

  useEffect(() => { onDraftChange?.({ customerName, customerPhone, count: cartProductCount }); }, [customerName, customerPhone, cartProductCount, onDraftChange]);


  useEffect(() => {
    const sound = new Audio(checkAnimationSound);
    sound.preload = "auto";
    paymentSoundRef.current = sound;

    return () => {
      clearTimeout(paymentTimerRef.current);
      sound.pause();
      sound.currentTime = 0;
      paymentSoundRef.current = null;
    };
  }, []);

  /* =====================================================
     PRODUCT MODAL
  ===================================================== */

  const [isModalOpen, setIsModalOpen] =
    useState(false);

  const [editingProduct, setEditingProduct] =
    useState(null);

  /* =====================================================
     DELETE
  ===================================================== */

  const [deleteModalOpen, setDeleteModalOpen] =
    useState(false);

  const [productToDeleteId, setProductToDeleteId] =
    useState(null);

  /* =====================================================
     RECEIPT
  ===================================================== */

  const [receiptOpen, setReceiptOpen] =
    useState(false);

  useEffect(() => { onBusyChange?.(paymentOpen || !!quickAddProduct || receiptOpen || draftPickerOpen || saveDraftOpen || reserveConfirmOpen); }, [paymentOpen, quickAddProduct, receiptOpen, draftPickerOpen, saveDraftOpen, reserveConfirmOpen, onBusyChange]);

  const [receiptNumber, setReceiptNumber] =
    useState("");

  const [receiptDate, setReceiptDate] =
    useState("");

  /* =====================================================
     FORM
  ===================================================== */

  const [formData, setFormData] = useState({
    name: "",
    category: "Maishiy kimyo",
    price: "",
    stock: "",
    image: "??",
  });

  /* =====================================================
     FILTER
  ===================================================== */

  const saleProducts = isDefectSale ? productList.flatMap(defectSaleRows) : productList;
  const searchScores = new Map();
  const filtered = saleProducts.filter((p) => {
    const score = smartSearchScore(search, [p.name, p.shortName, p.sku, p.id, p.category, p.brand]);
    searchScores.set(p, score);
    const matchSearch = score > 0;

    const matchSelect =
      !selectedProductSelect ||
      p.id.toString() ===
      selectedProductSelect;

    return matchSearch && matchSelect && saleMatchesProduct({ items: [p] }, productList, categoryFilter);
  }).sort((a, b) => (String(search || "").trim() ? (searchScores.get(b) || 0) - (searchScores.get(a) || 0) : 0) || a.name.localeCompare(b.name, "uz", { sensitivity: "base", numeric: true }));

  /* Bazada bir xil mahsulot (nomi + SKU + brend bir xil) bir necha qator bo'lib qolgan bo'lsa,
     POS'da faqat bittasi ko'rinsin: qoldig'i bor qatorlar ko'rsatiladi, tugaganlari yashiriladi.
     Hammasi tugagan bo'lsa — bitta "Tugagan" kartasi qoladi. */
  const productDuplicateKey = (p) => [p.name, p.sku, p.brand].map(normalizeProductText).join("|");
  const visibleProducts = isDefectSale ? filtered : (() => {
    const groups = new Map();
    filtered.forEach((p) => {
      const key = productDuplicateKey(p);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    });
    const keep = new Set();
    groups.forEach((items) => {
      const inStock = items.filter((p) => availableStock(p) > 0 || cart.some((c) => String(c.id) === String(p.id) && !c.defectId));
      if (inStock.length) inStock.forEach((p) => keep.add(p));
      else keep.add(items.reduce((best, p) => (Number(p.stock || 0) > Number(best.stock || 0) ? p : best), items[0]));
    });
    return filtered.filter((p) => keep.has(p));
  })();

  const assignUnassignedItems = (addressId) => {
    setCart((previous) => previous.map((item) =>
      item.addressId
        ? item
        : { ...item, addressId, cartKey: posCartKeyFor(item.id, addressId, item.defectId) }
    ));
  };

  const addDeliveryAddress = (details) => {
    const newAddress = { id: createAddressId(), ...details, deliveryDate: details.deliveryDate ?? todayForDateInput(), deliveryDateConfirmed: Boolean(details.deliveryDateConfirmed) };
    if (addresses.length === 0) {
      const typedAddress = deliveryAddress.trim();
      if (typedAddress) {
        const primary = {
          id: createAddressId(),
          name: "Asosiy manzil",
          address: typedAddress,
          phone: "",
          deliveryDate,
          deliveryDateConfirmed: false,
        };
        setAddresses([primary, newAddress]);
        assignUnassignedItems(primary.id);
      } else {
        setAddresses([newAddress]);
        setDeliveryAddress(newAddress.address);
        assignUnassignedItems(newAddress.id);
      }
    } else {
      const currentAddresses = addresses.length === 1 && deliveryAddress.trim()
        ? [{ ...addresses[0], address: deliveryAddress.trim() }]
        : addresses;
      setAddresses([...currentAddresses, newAddress]);
    }
    setDeliveryDate(newAddress.deliveryDate);
    setSelectedAddressId(newAddress.id);
    setAddressConfirmed(false);
    setAddressError("");
  };

  const confirmDeliveryAddresses = () => {
    if (addresses.length > 1) {
      if (!selectedAddressId) {
        setAddressError("Yetkazib berish manzilini tanlang.");
        return false;
      }
      const confirmedAddresses = addresses.map((address) => address.id === selectedAddressId
        ? { ...address, deliveryDateConfirmed: true }
        : address);
      setAddresses(confirmedAddresses);
      setAddressError("");
      const currentIndex = addresses.findIndex((address) => address.id === selectedAddressId);
      const nextAddress = [...confirmedAddresses.slice(currentIndex + 1), ...confirmedAddresses.slice(0, currentIndex)]
        .find((address) => !address.deliveryDateConfirmed);
      if (nextAddress) {
        setSelectedAddressId(nextAddress.id);
        setAddressConfirmed(false);
      } else {
        setAddressConfirmed(true);
      }
      return true;
    }

    const addressText = deliveryAddress.trim();
    if (addresses.length === 0) {
      if (addressText) {
        const id = createAddressId();
        setAddresses([{ id, name: "Asosiy manzil", address: addressText, phone: "", deliveryDate, deliveryDateConfirmed: false }]);
        setSelectedAddressId(id);
        assignUnassignedItems(id);
      }
    } else {
      setAddresses([{ ...addresses[0], address: addressText || addresses[0].address }]);
      setSelectedAddressId(addresses[0].id);
    }
    setAddressError("");
    setAddressConfirmed(Boolean(addressText || addresses.length));
    return true;
  };

  const moveItemToAddress = (cartKey, addressId) => {
    if (!addresses.some((address) => address.id === addressId)) return;
    setCart((previous) => {
      const item = previous.find((entry) => entry.cartKey === cartKey);
      if (!item || item.addressId === addressId) return previous;
    const nextKey = posCartKeyFor(item.id, addressId, item.defectId);
      const existing = previous.find((entry) => entry.cartKey === nextKey);
      if (existing) {
        return previous
          .filter((entry) => entry.cartKey !== cartKey)
          .map((entry) => entry.cartKey === nextKey
            ? { ...entry, qty: entry.qty + item.qty }
            : entry);
      }
      return previous.map((entry) => entry.cartKey === cartKey
        ? { ...entry, addressId, cartKey: nextKey }
        : entry);
    });
  };

  /* =====================================================
     ADD TO CART
  ===================================================== */

  // options.price — sotuvchi oynada o'zgartirgan bir birlik narxi (aks holda mahsulot narxi olinadi).
  const addToCart = (p, quantity = 1, selectedDefects = [], options = {}) => {
    const mainQuantity = Math.floor(Number(quantity));
    const customPrice = (value) => (value === undefined || value === null || value === "" || !Number.isFinite(Number(value)) || Number(value) < 0 ? undefined : Number(value));
    // Mahsulot oynasida tanlangan valyuta kursi (asosiy kursdan alohida) tovar bilan birga saqlanadi.
    const rateFields = (source) => (Number(source?.usdRate) > 0 ? { usdRate: Number(source.usdRate), priceCurrency: source.priceCurrency === "USD" ? "USD" : "UZS", rateSource: source.rateSource || "" } : {});
    const lines = [];
    if (Number.isFinite(mainQuantity) && mainQuantity > 0) lines.push({ product: p, quantity: mainQuantity, price: customPrice(options.price), rate: rateFields(options) });
    (Array.isArray(selectedDefects) ? selectedDefects : []).forEach((selected) => {
      const { product, quantity: defectQuantity, price } = selected;
      const requested = Math.floor(Number(defectQuantity));
      if (product && Number.isFinite(requested) && requested > 0) lines.push({ product, quantity: requested, price: customPrice(price), rate: rateFields(selected) });
    });
    if (!lines.length) return false;

    for (const line of lines) {
      const defectLine = Boolean(line.product?.defectId);
      if (allowBorrow && !defectLine) continue;
      const available = availableStock(line.product);
      if (available <= 0) {
        warning("Mahsulot tugagan", `${line.product.name} hozir omborda mavjud emas.`);
        return false;
      }
      const totalInCart = cart
        .filter((item) => item.id === line.product.id && (defectLine ? item.isDefectSale && item.defectId === line.product.defectId : !item.isDefectSale))
        .reduce((sum, item) => sum + item.qty, 0);
      if (totalInCart + line.quantity > available) {
        warning("Miqdor cheklangan", `${line.product.name} uchun ombordagi qoldiq yetarli emas.`);
        return false;
      }
    }

    setCart((previous) => {
      const addressId = selectedAddressId || addresses[0]?.id || null;
      return lines.reduce((next, line) => {
        const item = line.product;
        const defectLine = Boolean(item.defectId);
        const cartKey = posCartKeyFor(item.id, addressId, defectLine ? item.defectId : null);
        const existing = next.find((entry) => entry.cartKey === cartKey);
        if (existing) {
          return next.map((entry) => entry.cartKey === cartKey ? { ...entry, qty: entry.qty + line.quantity, ...(line.price !== undefined ? { price: line.price } : {}), ...line.rate } : entry);
        }
        return [...next, {
          id: item.id,
          cartKey,
          addressId,
          name: item.name,
          price: line.price !== undefined ? line.price : Number(defectLine ? item.defectPrice : item.price),
          // Asl (katalogdagi) narx — oynada narx o'zgartirilsa ham xarid tafsilotlarida solishtirish uchun saqlanadi.
          originalPrice: Number(defectLine ? item.defectPrice ?? item.price : item.price) || 0,
          image: item.image,
          qty: line.quantity,
          discount: 0,
          ...line.rate,
          ...(defectLine ? { defectId: item.defectId, defectStatus: item.defectStatus, defectReason: item.defectReason, isDefectSale: true } : {}),
        }];
      }, [...previous]);
    });
    const itemCount = lines.reduce((sum, line) => sum + line.quantity, 0);
    success("Mahsulot qo'shildi", `${p.name} va tanlangan braklar savatchaga ${itemCount} dona qo'shildi.`);
    return true;
  };

  const openQuickAdd = (product) => {
    setQuickAddProduct(product);
    setQuickAddQuantity("1");
    setQuickAddInitialDefectId(null);
  };

  const closeQuickAdd = () => {
    setQuickAddProduct(null);
    setQuickAddInitialDefectId(null);
  };

  const confirmQuickAdd = (quantity, defectLines = [], options = {}) => {
    if (addToCart(quickAddProduct, quantity, defectLines, options)) setQuickAddProduct(null);
  };

  /* =====================================================
     UPDATE QTY
  ===================================================== */

  const updateQty = (cartKey, delta) => {
    setCart((previous) => {
      const current = previous.find((item) => item.cartKey === cartKey);
      if (!current) return previous;
      const product = productList.find((item) => item.id === current.id);
      const otherQty = previous
        .filter((item) => item.id === current.id && (current.isDefectSale ? item.defectId === current.defectId : !item.isDefectSale) && item.cartKey !== cartKey)
        .reduce((sum, item) => sum + item.qty, 0);
      const available = allowBorrow && !current.isDefectSale ? Infinity : product ? (current.isDefectSale ? availableDefectStock(product, current.defectId) : availableStock(product)) - otherQty : Infinity;
      const nextQty = Math.max(0, Math.min(current.qty + delta, available));
      return previous
        .map((item) => item.cartKey === cartKey ? { ...item, qty: nextQty } : item)
        .filter((item) => item.qty > 0);
    });
  };

  /* =====================================================
     EXACT QTY
  ===================================================== */

  const setExactQty = (cartKey, newQty) => {
    setCart((previous) => {
      const current = previous.find((item) => item.cartKey === cartKey);
      if (!current) return previous;
      const product = productList.find((item) => item.id === current.id);
      const otherQty = previous
        .filter((item) => item.id === current.id && (current.isDefectSale ? item.defectId === current.defectId : !item.isDefectSale) && item.cartKey !== cartKey)
        .reduce((sum, item) => sum + item.qty, 0);
      const available = allowBorrow && !current.isDefectSale ? Infinity : product ? (current.isDefectSale ? availableDefectStock(product, current.defectId) : availableStock(product)) - otherQty : Infinity;
      const nextQty = Math.max(0, Math.min(newQty, available));
      return previous
        .map((item) => item.cartKey === cartKey ? { ...item, qty: nextQty } : item)
        .filter((item) => item.qty > 0);
    });
  };

  /* =====================================================
     REMOVE
  ===================================================== */

  // Faqat shu sotuvdagi bitta tovar narxi o'zgaradi, mahsulotning katalogdagi narxi o'zgarmaydi.
  const setItemPrice = (cartKey, price) => {
    if (!Number.isFinite(price) || price <= 0) return;
    setCart((previous) => previous.map((item) => item.cartKey === cartKey ? { ...item, price } : item));
  };

  // Tovarning jami summasi yozilsa, 1 dona narxi shundan hisoblanadi (jami aniq yozilgandek qolishi uchun narx yaxlitlanmaydi).
  const setItemTotal = (cartKey, value) => {
    if (!Number.isFinite(value) || value <= 0) return;
    setCart((previous) => previous.map((item) => item.cartKey === cartKey && Number(item.qty) > 0 ? { ...item, price: value / Number(item.qty) } : item));
  };

  // "Qoralamadan qo'shish": saqlangan qoralamadagi tovarlar shu mijozning savatchasiga qo'shiladi.
  // Qoralama darhol o'chmaydi — sotuv yakunlanganda (yoki band qilinganda) o'chadi, shunda bekor qilinsa yo'qolmaydi.
  const usedDraftIds = mergedDraftIds.filter((id) => savedDrafts.find((draft) => draft.id === id)?.cart.some((line) => cart.some((item) => String(item.id) === String(line.id))));
  const draftPickerRows = savedDrafts
    .filter((draft) => draft.cart.length && draft.id !== sourceSaleDraftId && !usedDraftIds.includes(draft.id) && draft.cart.every((item) => Boolean(item.isDefectSale) || !isDefectSale))
    .map((draft) => ({
      draft,
      own: Boolean((phoneDigits(customerPhone) && phoneDigits(draft.customerPhone || "") === phoneDigits(customerPhone))
        || (customerName.trim() && normalizeProductText(draft.customerName) === normalizeProductText(customerName))),
    }))
    .sort((a, b) => Number(b.own) - Number(a.own));
  const addDraftToCart = (draft) => {
    const addressId = selectedAddressId || addresses[0]?.id || null;
    const missing = draft.cart.find((item) => !productList.some((product) => String(product.id) === String(item.id)));
    if (missing) { warning("Tovar topilmadi", `${missing.name || "Mahsulot"} mahsulotlar ro'yxatida yo'q.`); return; }
    const next = draft.cart.reduce((items, line) => {
      const cartKey = posCartKeyFor(line.id, addressId, line.isDefectSale ? line.defectId : null);
      const existing = items.find((item) => item.cartKey === cartKey);
      return existing
        ? items.map((item) => item.cartKey === cartKey ? { ...item, qty: item.qty + Number(line.qty || 0) } : item)
        : [...items, { ...line, cartKey, addressId }];
    }, cart);
    const insufficient = findInsufficientCartItem(next, productList, reservedStock, allowBorrow);
    if (insufficient) { warning("Tovar yetarli emas", `${insufficient.name || "Mahsulot"} uchun ombordagi qoldiq yetarli emas.`); return; }
    setCart(next);
    setMergedDraftIds((ids) => [...new Set([...ids, draft.id])]);
    if (!customerName.trim() && draft.customerName) setCustomerName(capitalizeCustomerName(draft.customerName));
    if (!customerPhone && draft.customerPhone) setCustomerPhone(phoneDigits(draft.customerPhone));
    setDraftPickerOpen(false);
    success("Qoralama qo'shildi", `${uniqueProductCount(draft.cart)} xil tovar savatchaga qo'shildi.`);
  };
  const finishMergedDrafts = () => { usedDraftIds.forEach((id) => deleteSaleDraft(id)); setMergedDraftIds([]); };

  const removeItem = (cartKey) => {
    setCart((prev) =>
      prev.filter((c) => c.cartKey !== cartKey)
    );
  };

  const clearCart = () => {
    setCart([]);
    setMergedDraftIds([]);
    setGlobalDiscount(0);
  };

  // "Band qilish": avval tekshiriladi va tasdiqlash oynasi chiqadi; haqiqiy saqlash confirmed === true bo'lganda bajariladi.
  const requestSaveOrder = (confirmed = false) => {
    if (!cart.length) { warning("Buyurtma bo‘sh", "Avval mahsulot tanlang."); return false; }
    const missingName = !customerName.trim();
    const badPhone = !/^\d{9}$/.test(phoneDigits(customerPhone));
    if (missingName || badPhone) {
      setCustomerFieldErrors({ name: missingName, phone: badPhone });
      setCustomerError("");
      warning(
        "Mijoz ma'lumotlari to'ldirilmagan",
        missingName && badPhone ? "Band qilish uchun mijoz ismi va telefon raqamini kiriting." : missingName ? "Band qilish uchun mijoz ismini kiriting." : "Band qilish uchun telefon raqamini to'liq (9 ta raqam) kiriting.",
      );
      document.getElementById(missingName ? "pos-customer-name" : "pos-customer-phone")?.focus();
      return false;
    }
    let products = productList;
    try { const savedProducts = getProducts(null); if (Array.isArray(savedProducts)) products = savedProducts; } catch {}
    const reservations = readReservedQuantitiesByCondition(activeReservationOrderId);
    const insufficient = findInsufficientCartItem(cart, products, reservations);
    if (insufficient) { setProductList(products); warning("Tovar yetarli emas", `${insufficient.name || "Mahsulot"}: band qilinmagan qoldiqdan ko‘p miqdor kiritildi.`); return false; }
    if (confirmed !== true) { setCustomerError(""); setReserveConfirmOpen(true); return true; }
    const advancePaymentAmount = Math.min(Math.max(0, Math.round(total)), toBaseMoney(advancePayment));
    if (advancePaymentAmount > 0 && !advancePaymentMethod) { warning("To‘lov usulini tanlang", "Oldindan to‘lov uchun naqd yoki kartani tanlang."); setReserveConfirmOpen(true); return false; }
    let advanceReceivingCard = null;
    if (advancePaymentAmount > 0 && advancePaymentMethod === "card") {
      try {
        const existingAdvance = Number(initialOrderDraft?.advancePayment || 0);
        const savedSnapshot = initialOrderDraft?.advanceReceivingCard;
        advanceReceivingCard = selectedAdvanceCardId
          ? resolveReceivingCard(selectedAdvanceCardId)
          : savedSnapshot && savedSnapshot.id === initialOrderDraft?.advanceReceivingCard?.id && advancePaymentAmount === existingAdvance
            ? savedSnapshot
            : resolveReceivingCard("");
      } catch (cause) {
        warning(cause.message || "Pul qabul qiluvchi kartani tanlang.", "Oldindan to‘lovni qabul qilish kartasini tanlang.");
        setReserveConfirmOpen(true);
        return false;
      }
    }
    const now = new Date().toISOString();
    const reservedAdvancePayment = advancePaymentAmount;
    const previousOrder = activeReservationOrderId ? readOrders().find((item) => String(item.id) === String(activeReservationOrderId)) : null;
    const advanceUnchanged = previousOrder
      && Number(previousOrder.advancePayment || 0) === reservedAdvancePayment
      && (previousOrder.advancePaymentMethod || null) === (reservedAdvancePayment > 0 ? advancePaymentMethod : null)
      && (previousOrder.advanceReceivingCard?.number || "") === (advanceReceivingCard?.number || "");
    const saved = onSaveOrder?.({
      id: activeReservationOrderId || crypto.randomUUID(),
      orderNumber: initialOrderDraft?.orderNumber || ("B-" + Date.now().toString().slice(-6)),
      status: "reserved",
      cart,
      customerName: customerName.trim(),
      customerPhone: phoneDigits(customerPhone),
      globalDiscount,
      customTotal: isCustomTotal ? customTotal : null,
      subtotal,
      discountAmount: discountAmt,
      total: Math.round(total),
      advancePayment: reservedAdvancePayment,
      advancePaymentMethod: reservedAdvancePayment > 0 ? advancePaymentMethod : null,
      advanceReceivingCard: reservedAdvancePayment > 0 ? advanceReceivingCard : null,
      advancePaymentDate: reservedAdvancePayment > 0 ? (advanceUnchanged ? previousOrder.advancePaymentDate || previousOrder.updatedAt || now : now) : null,
      deliveryAddress,
      deliveryDate,
      addresses,
      deliveryAddresses: addresses,
      selectedAddressId,
      addressConfirmed,
      employeeId: currentUser?.type === "employee" ? currentUser.id : null,
      employeeName: currentUser?.type === "employee" ? currentUser.name : "",
      openedAt: initialOrderDraft?.openedAt || draftOpenedAt || now,
      updatedAt: now,
      createdAt: initialOrderDraft?.createdAt || now,
    });
    if (!saved) { warning("Buyurtma saqlanmadi", "Ma’lumotni saqlash imkoni bo‘lmadi. Qayta urinib ko‘ring."); return false; }
    if (sourceSaleDraftId) deleteSaleDraft(sourceSaleDraftId);
    finishMergedDrafts();
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerError("");
    setDeliveryAddress("");
    setDeliveryDate(todayForDateInput());
    setAddresses([]);
    setSelectedAddressId(null);
    setAddressConfirmed(false);
    setAddressError("");
    setGlobalDiscount(0);
    setAdvancePayment("");
    setAdvancePaymentMethod("");
    setSelectedAdvanceCardId("");
    success("Buyurtma vaqtincha saqlandi", "Mahsulotlar buyurtma uchun band qilindi.");
    onSaleActionComplete?.("Band qilingan");
    return true;
  };
  if (saveOrderActionRef) saveOrderActionRef.current = requestSaveOrder;

  const requestSaveSaleDraft = () => {
    if (!cart.length) {
      warning("Savatcha bo‘sh", "Saqlash uchun avval mahsulot tanlang.");
      return;
    }
    setCustomerError("");
    setSaveDraftOpen(true);
  };
  if (saveDraftActionRef) saveDraftActionRef.current = requestSaveSaleDraft;

  const confirmSaveSaleDraft = () => {
    const saved = onSaveSaleDraft?.({
      id: sourceSaleDraftId || crypto.randomUUID(),
      cart,
      customerName: customerName.trim(),
      customerPhone,
      globalDiscount,
      customTotal: isCustomTotal ? customTotal : null,
      deliveryAddress,
      deliveryDate,
      addresses,
      selectedAddressId,
      addressConfirmed,
      saleSection: saleSectionLabel ?? saleSection,
      openedAt: draftOpenedAt || new Date().toISOString(),
      savedAt: new Date().toISOString(),
    });
    if (!saved) {
      warning("Sotuv saqlanmadi", "Xotirada joy yetarli emas. Qayta urinib ko‘ring.");
      return;
    }
    finishMergedDrafts();
    setSaveDraftOpen(false);
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerError("");
    setDeliveryAddress("");
    setDeliveryDate(todayForDateInput());
    setAddresses([]);
    setSelectedAddressId(null);
    setAddressConfirmed(false);
    setAddressError("");
    setGlobalDiscount(0);
    if (activeReservationOrderId) {
      removeOrder(activeReservationOrderId);
      setActiveReservationOrderId(null);
    }
    success("Sotuv qoralamaga saqlandi", "Saqlangan sotuvni Qoralama bo‘limidan davom ettirishingiz mumkin.");
    onSaleActionComplete?.("Qoralama");
  };

  /* =====================================================
     EDIT PRODUCT
  ===================================================== */


  /* =====================================================
     DELETE MODAL
  ===================================================== */


  const confirmDeleteProduct = () => {
    if (productToDeleteId !== null) {
      const updated =
        productList.filter(
          (p) =>
            p.id !== productToDeleteId
        );

      setProductList(updated);

      saveProducts(updated);

      setCart((prev) =>
        prev.filter(
          (item) =>
            item.id !== productToDeleteId
        )
      );
    }

    setDeleteModalOpen(false);
    setProductToDeleteId(null);
  };

  const cancelDeleteProduct = () => {
    setDeleteModalOpen(false);
    setProductToDeleteId(null);
  };

  /* =====================================================
     CLOSE PRODUCT MODAL
  ===================================================== */

  const closeProductModal = () => {
    setIsModalOpen(false);
    setEditingProduct(null);
  };

  /* =====================================================
     SAVE PRODUCT
  ===================================================== */

  const handleSaveProduct = (e) => {
    e.preventDefault();

    if (
      !formData.name.trim() ||
      !formData.price
    ) {
      return;
    }

    if (editingProduct) {
      const updated = productList.map(
        (p) =>
          p.id === editingProduct.id
            ? {
              ...p,
              ...formData,
              name: formData.name.trim(),
              price: Number(
                formData.price
              ),
              stock: Number(
                formData.stock
              ),
            }
            : p
      );

      setProductList(updated);

      saveProducts(updated);
      const editedStock = Math.max(0, Number(formData.stock) || 0);
      setCart((previous) => {
        let remaining = editedStock;
        return previous.map((item) => {
          if (item.id !== editingProduct.id) return item;
          const qty = Math.min(item.qty, remaining);
          remaining -= qty;
          return {
            ...item,
            name: formData.name.trim(),
            price: Number(formData.price),
            image: formData.image,
            qty,
          };
        }).filter((item) => item.qty > 0);
      });
    } else {
      const newProduct = {
        id: Date.now(),
        ...formData,
        name: formData.name.trim(),
        price: Number(formData.price),
        stock:
          Number(formData.stock) || 0,
      };

      const updated = [
        newProduct,
        ...productList,
      ];

      setProductList(updated);

      saveProducts(updated);
    }

    closeProductModal();
  };

  /* =====================================================
     TOTALS
  ===================================================== */

  const {
    subtotal,
    calculatedTotal,
    total,
    isCustom: isCustomTotal,
    discountPercent,
    discountAmount: discountAmt,
    markupAmount,
  } = cartTotals(cart, globalDiscount, customTotal);
  // Savatcha yoki chegirma o'zgargan bo'lsa eski qo'lda yozilgan narx qayta tiklanib qolmasin.
  useEffect(() => { if (customTotal && !isCustomTotal) setCustomTotal(null); }, [customTotal, isCustomTotal]);
  const changeTotal = (value) => setCustomTotal(makeCustomTotal(value, calculatedTotal));

  // Savatchadagi tovarlarning olingan (tan) narxi bo'yicha jami.
  const productById = new Map(productList.map((product) => [String(product.id), product]));
  const unitCostOf = (item) => {
    const product = productById.get(String(item.id));
    return Number(item.isDefectSale ? (item.defectCost ?? product?.defectUnitPrice ?? product?.cost) : (product?.cost ?? item.cost)) || 0;
  };
  const costTotal = cart.reduce((sum, item) => sum + unitCostOf(item) * Number(item.qty || 0), 0);

  const downloadCartList = () => {
    if (!cart.length) return;
    downloadCartPdf({
      title: customerName.trim() || tx("Mijoz"),
      phone: customerPhone,
      globalDiscount: Number(globalDiscount) || 0,
      customTotal,
      items: cart.map((item) => {
        const product = productById.get(String(item.id));
        return {
          name: `${item.name || product?.name || tx("Mahsulot")}${item.isDefectSale ? ` (${tx("brak")})` : ""}`,
          unit: item.measurementUnit || item.unit || product?.measurementUnit || product?.unit || "dona",
          qty: Number(item.qty) || 0,
          price: Number(item.price) || 0,
          discount: Number(item.discount) || 0,
          cost: unitCostOf(item),
        };
      }),
    });
  };

  const canSaveOrder = Boolean(orderMode && cart.length && customerName.trim() && /^\d{9}$/.test(phoneDigits(customerPhone)));
  useEffect(() => { onOrderSaveAvailabilityChange?.(canSaveOrder); }, [canSaveOrder, onOrderSaveAvailabilityChange]);

  const savedReceiptAddresses = completedSale?.deliveryAddresses?.length
    ? completedSale.deliveryAddresses
    : addresses;
  const receiptAddressRows = savedReceiptAddresses
    .filter((address) => address.address?.trim() || address.deliveryDate)
    .map((address) => ({ address: address.address?.trim() || "—", deliveryDate: address.deliveryDate || "" }));
  if (!receiptAddressRows.length) {
    const address = completedSale?.deliveryAddress || deliveryAddress;
    const scheduledDate = completedSale?.items?.find((item) => item.deliveryDate)?.deliveryDate || (deliveryDateSelected ? deliveryDate : "");
    if (address?.trim() || scheduledDate) receiptAddressRows.push({ address: address?.trim() || "—", deliveryDate: scheduledDate });
  }
  /* =====================================================
     RECEIPT OPEN
  ===================================================== */

  const handleOpenReceipt = () => {
    if (cart.length === 0) {
      return;
    }

    // Mijoz ismi majburiy emas: kiritilmasa "Ismsiz" deb yoziladi.
    if (customerPhone && !/^\d{9}$/.test(customerPhone)) {
      setCustomerError("Telefon raqamini 9 ta raqam bilan kiriting.");
      return;
    }

    setCustomerError("");

    const now = new Date();

    const receiptId =
      `CHK-${now.getTime()}`;

    const formattedDate =
      now.toLocaleString("uz-UZ", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });

    setReceiptNumber(receiptId);
    setReceiptDate(formattedDate);

    setReceiptOpen(true);
  };

  /* =====================================================
     CLOSE RECEIPT
  ===================================================== */

  const handleCloseReceipt = () => {
    if (paymentComplete) {
      handleNewSale();
      return;
    }
    setReceiptOpen(false);
  };

  /* =====================================================
     PRINT RECEIPT
  ===================================================== */

  const handlePrintReceipt = () => {
    window.print();
  };

  // A4 sotuv hujjati (PDF): tovarlarning o'lchov birligi mahsulotlar ro'yxatidan olinadi.
  const [autoPrintA4, setAutoPrintA4] = useState(() => getSaleA4AutoPrint());
  const autoPrintedSaleRef = useRef(null);
  const printSaleDocument = (sale) => {
    if (!sale) return;
    printSaleA4({
      ...sale,
      items: (sale.items || []).map((item) => {
        const product = productById.get(String(item.id));
        return { ...item, unit: item.unit || item.measurementUnit || product?.measurementUnit || product?.unit || "dona" };
      }),
    }, { companyName });
  };
  // To'lovdan keyin chek oynasi ochilganda A4 hujjat avtomatik printerga yuboriladi (har sotuv uchun bir marta).
  useEffect(() => {
    if (!receiptOpen || !paymentComplete || !completedSale || !autoPrintA4) return;
    const key = completedSale.id || completedSale.receiptNumber;
    if (autoPrintedSaleRef.current === key) return;
    autoPrintedSaleRef.current = key;
    printSaleDocument(completedSale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receiptOpen, paymentComplete, completedSale, autoPrintA4]);

  /* =====================================================
     CHECKOUT
  ===================================================== */

  const handleCheckout = () => {
    if (cart.length === 0) {
      return;
    }

    const trimmedPhone =
      customerPhone.trim();

    if (trimmedPhone && !/^\d{9}$/.test(trimmedPhone)) {
      setCustomerError("Telefon raqamini 9 ta raqam bilan kiriting.");
      return;
    }

    setCustomerError("");
    setAddressError("");
    // Ismsiz sotuvda summa maydoniga to'liq summa avtomatik yoziladi; sotuvchi uni tahrirlab kamaytirishi mumkin.
    setPaymentAmount(activeReservedOrder ? "" : orderMode || anonymousSale ? String(Math.round(total)) : "");
    setPaymentMethod("cash");
    setSelectedCardId("");
    setDebtDueDate(getDefaultDebtDueDate());
    setPaymentError("");
    setPaymentComplete(false);
    setPaidAmount(0);
    setPaymentOpen(true);
  };

  const closePayment = () => {
    if (paymentComplete) {
      handleNewSale();
      return;
    }
    setPaymentOpen(false);
    setPaymentError("");
  };

  const confirmPayment = () => {
    if (!paymentOpen || paymentComplete || paymentSubmittingRef.current || cart.length === 0) return;
    const currentProducts = getProducts();
    const currentReservations = readReservedQuantitiesByCondition(activeReservationOrderId);
    const insufficient = findInsufficientCartItem(cart, currentProducts, currentReservations, allowBorrow);
    if (insufficient) { setProductList(currentProducts); setPaymentError(`${insufficient.name}: band qilinmagan mahsulot yetarli emas. Miqdorni kamaytiring.`); return; }
    const grossSaleTotal = Math.round(total);
    const reservedOrder = activeReservationOrderId
      ? readOrders().find((order) => String(order.id) === String(activeReservationOrderId) && order.status === "reserved") || null
      : null;
    const priorAdvanceAmount = Math.min(grossSaleTotal, Math.max(0, Number(reservedOrder?.advancePayment || 0)));
    // Sotuvchi jami summadan ko'p pul olishi mumkin: ortiqchasi ham qabul qilingan to'lov (daromad) sifatida yoziladi.
    const grossDueAmount = Math.max(0, grossSaleTotal - priorAdvanceAmount);
    // Ismsiz sotuvda summa avtomatik to'liq yoziladi; kamaytirilsa farqi qarz emas, chegirma bo'ladi.
    // Shu mijoz oynasining valyutasi va kursi sotuv bilan birga saqlanadi (tarix ham shu valyutada ko'rinadi).
    const saleCurrencySettings = getCurrencySettings();
    const saleCurrencyCode = saleCurrencySettings.code === "USD" && saleCurrencySettings.usdRate > 0 ? "USD" : "UZS";
    const saleUsdRate = saleCurrencySettings.usdRate > 0 ? Number(saleCurrencySettings.usdRate) : 0;
    const enteredPayment = anonymousSale && paymentAmount === "" ? grossDueAmount : paymentAmount === "" ? 0 : Math.max(0, Math.round(Number(paymentAmount) || 0));
    // Dollarda summa sentgacha yaxlitlanadi: 1 sentdan kichik farq qarz yoki ortiqcha to'lov bo'lib qolmasin.
    const amount = saleCurrencyCode === "USD" && enteredPayment > 0 && Math.abs(enteredPayment - grossDueAmount) < saleUsdRate * 0.01 ? grossDueAmount : enteredPayment;
    const reportError = setPaymentError;
    if (anonymousSale && grossDueAmount > 0 && amount <= 0) {
      reportError("To'lov summasini kiriting.");
      return;
    }
    const anonymousDiscount = anonymousSale ? Math.max(0, grossDueAmount - amount) : 0;
    const saleTotal = grossSaleTotal - anonymousDiscount;
    const dueAmount = Math.max(0, saleTotal - priorAdvanceAmount);
    const overpaidAmount = Math.max(0, amount - dueAmount);
    const totalPaid = Math.min(saleTotal, priorAdvanceAmount + amount);
    if (totalPaid < saleTotal && !debtDueDate) {
      reportError("Qolgan qarzni qaytarish muddatini tanlang.");
      return;
    }
    let receivingCard = null;
    if (amount > 0 && paymentMethod === "card") {
      try {
        receivingCard = resolveReceivingCard(selectedCardId);
      } catch (cause) {
        reportError(cause.message);
        return;
      }
    }
    paymentSubmittingRef.current = true;
    const remainingDebt = Math.max(0, saleTotal - totalPaid);
    const trimmedName = capitalizeCustomerName(customerName.trim()) || "Ismsiz";
    const trimmedPhone = customerPhone.trim();
    const typedAddress = deliveryAddress.trim();

    const scheduledDeliveryDate = deliveryDateSelected ? deliveryDate : "";
    const checkoutAddresses = addresses.length === 0
      ? (typedAddress || scheduledDeliveryDate
        ? [{ id: createAddressId(), name: "Asosiy manzil", address: typedAddress, phone: "", deliveryDate: scheduledDeliveryDate }]
        : [])
      : addresses.length === 1
        ? [{ ...addresses[0], address: typedAddress || addresses[0].address, deliveryDate: scheduledDeliveryDate }]
        : addresses.map((address) => ({ ...address, deliveryDate: scheduledDeliveryDate }));
    const primaryAddress = checkoutAddresses[0]?.address || "";

    try {

    /* =================================================
       CUSTOMER
    ================================================= */

    const savedCustomers = getData(customerStorageKey, null);
    const customersList = savedCustomers !== null
      ? savedCustomers
      : customerStorageKey === "crm_additional_pos_customers"
        ? []
        : [];
    const existingIndex =
      customersList.findIndex(
        (c) =>
          c.name?.trim().toLowerCase() === trimmedName.toLowerCase() &&
          (trimmedPhone
            ? phoneDigits(c.phone) === trimmedPhone
            : phoneDigits(c.phone) === "")
      );

    let customerId;

    if (existingIndex !== -1) {
      customerId =
        customersList[existingIndex].id;

      const currentDebt = Number(customersList[existingIndex].debt || 0);
      const updatedDebt = currentDebt + remainingDebt;

      customersList[existingIndex] = {
        ...customersList[existingIndex],
        phone: trimmedPhone
          ? `+998 ${formatUzPhone(trimmedPhone)}`
          : customersList[
            existingIndex
          ].phone,
        // Xaridlar soni = sotuvlar soni (dona soni emas).
        purchases:
          Number(
            customersList[
              existingIndex
            ].purchases || 0
          ) + 1,
        spent:
          Number(
            customersList[
              existingIndex
            ].spent || 0
          ) + saleTotal,
        debt: updatedDebt,
        status: updatedDebt > 0 && customersList[existingIndex].status !== "vip"
          ? "debtor"
          : customersList[existingIndex].status,
        lastPurchase:
          new Date()
            .toISOString()
            .split("T")[0],
        address: primaryAddress,
      };
    } else {
      customerId = Date.now();

      const newCustomer = {
        id: customerId,
        name: trimmedName,
        phone: trimmedPhone
          ? `+998 ${formatUzPhone(trimmedPhone)}`
          : "Ko'rsatilmagan",
        region: "Toshkent",
        status: remainingDebt > 0 ? "debtor" : "active",
        purchases: 1,
        spent: saleTotal,
        debt: remainingDebt,
        lastPurchase:
          new Date()
            .toISOString()
            .split("T")[0],
        address: primaryAddress,
      };

      customersList.unshift(
        newCustomer
      );
    }

    setData(customerStorageKey, customersList);

    /* =================================================
       RECEIPT NUMBER
    ================================================= */

    const now = new Date();

    const saleReceiptNumber =
      receiptNumber ||
      `CHK-${now.getTime()}`;

    /* =================================================
       QO'SHNIDAN OLINGAN (ПЕРЕХОД) TOVARLAR
       Omborda yetmagan miqdor qo'shnidan olinadi. Chekka yozilmaydi — faqat "Qarzdagi tovar" bo'limida ko'rinadi.
    ================================================= */

    const borrowedByProduct = new Map();
    const borrowedItems = [];
    if (allowBorrow) {
      const normalQtyByProduct = new Map();
      cart.filter((item) => !item.isDefectSale).forEach((item) => normalQtyByProduct.set(String(item.id), (normalQtyByProduct.get(String(item.id)) || 0) + Number(item.qty || 0)));
      normalQtyByProduct.forEach((quantity, productId) => {
        const product = currentProducts.find((entry) => String(entry.id) === productId);
        const borrowed = Math.max(0, quantity - ownAvailableStock(product, currentReservations));
        if (!borrowed) return;
        borrowedByProduct.set(productId, borrowed);
        const line = cart.find((item) => String(item.id) === productId && !item.isDefectSale);
        const unitCost = Number(product?.cost || 0);
        borrowedItems.push({
          id: `PER-${now.getTime()}-${borrowedItems.length + 1}`,
          productId: product?.id ?? line?.id, productName: product?.name || line?.name || "", sku: product?.sku || "", brand: product?.brand || "", category: product?.category || "",
          unit: product?.measurementUnit || "dona", quantity: borrowed, soldQuantity: quantity, unitCost, total: borrowed * unitCost, salePrice: Number(line?.price || 0),
          status: "open", paidAmount: 0, payments: [], note: "", date: now.toISOString(),
        });
      });
    }

    /* =================================================
       SALE OBJECT
    ================================================= */

    const sale = {
      id: nextDocumentNumber(getData(salesStorageKey, []), salesDocumentType, now),

      receiptNumber:
        saleReceiptNumber,

      customerId,
      employeeId: currentUser?.type === "employee" ? currentUser.id : null,
      employeeName: currentUser?.type === "employee" ? currentUser.name : "",
      sourceOrderId: activeReservationOrderId || null,
      saleSection: saleSectionLabel ?? saleSection,
      isDefectSale,
      hasDefectItems: cart.some((item) => item.isDefectSale),
      customer: trimmedName,
      products: cartProductCount,
      productIds: [...new Set(cart.map((item) => item.id))],
      amount: saleTotal,
      paidAmount: totalPaid,
      initialPaidAmount: amount,
      ...(overpaidAmount > 0 ? { overpaidAmount } : {}),
      debtBalance: remainingDebt,
      debtDueDate: remainingDebt > 0 ? debtDueDate : "",
      status: totalPaid === 0 ? "debt" : remainingDebt > 0 ? "partial" : "paid",
      payment: amount > 0 ? paymentMethod === "card" ? "Karta" : "Naqd" : priorAdvanceAmount > 0 ? reservedOrder?.advancePaymentMethod === "card" ? "Karta" : "Naqd" : "Qarz",
      receivingCard,
      cardLast4: receivingCard?.number.slice(-4) || "",

      customerName: trimmedName,

      customerPhone: trimmedPhone
        ? `+998 ${formatUzPhone(trimmedPhone)}`
        : "Ko'rsatilmagan",

      deliveryAddress: primaryAddress,
      deliveryAddresses: checkoutAddresses.map((address) => ({
        ...address,
        productCount: uniqueProductCount(cart.filter((item) => item.addressId === address.id)),
      })),

      items: cart.map((item) => {
        const itemAddressId = item.addressId || checkoutAddresses[0]?.id || null;
        const selectedDeliveryAddress = checkoutAddresses.find((address) => address.id === itemAddressId);
        const deliveryDate = scheduledDeliveryDate;
        const pickupPending = deliveryDateSelected && /^\d{4}-\d{2}-\d{2}$/.test(deliveryDate);
        return {
          id: item.id,
          addressId: itemAddressId,
          deliveryAddress: selectedDeliveryAddress?.address || primaryAddress,
          deliveryDate,
          deliveryStatus: pickupPending ? "waiting" : "delivered",
          name: item.name,
          price: Number(item.price),
          ...(Number(item.originalPrice) > 0 ? { originalPrice: Number(item.originalPrice) } : {}),
          qty: Number(item.qty),
          ...(item.defectId ? { defectId: item.defectId, defectStatus: item.defectStatus, defectReason: item.defectReason, isDefectSale: true } : {}),
          ...(Number(item.usdRate) > 0 ? { usdRate: Number(item.usdRate), priceCurrency: item.priceCurrency || "UZS", rateSource: item.rateSource || "", priceUsd: Math.round((Number(item.price) / Number(item.usdRate)) * 100) / 100 } : {}),
          total: Number(item.price) * Number(item.qty),
        };
      }),

      subtotal: Number(subtotal),

      discountPercent,

      discountAmount:
        Number(discountAmt) + anonymousDiscount,
      ...(anonymousDiscount > 0 ? { paymentDiscountAmount: anonymousDiscount } : {}),
      ...(markupAmount > 0 ? { markupAmount } : {}),

      total: saleTotal,

      currency: saleCurrencyCode,
      ...(saleUsdRate > 0 ? { usdRate: saleUsdRate } : {}),
      ...(saleCurrencyCode === "USD" ? {
        totalUsd: Math.round((saleTotal / saleUsdRate) * 100) / 100,
        paidAmountUsd: Math.round((totalPaid / saleUsdRate) * 100) / 100,
        debtBalanceUsd: Math.round((remainingDebt / saleUsdRate) * 100) / 100,
      } : {}),

      paymentMethod: amount > 0 ? paymentMethod === "card" ? "Karta" : "Naqd" : priorAdvanceAmount > 0 ? reservedOrder?.advancePaymentMethod === "card" ? "Karta" : "Naqd" : "Qarz",

      date:
        now.toISOString(),

      formattedDate:
        now.toLocaleString("uz-UZ"),
      ...(borrowedItems.length ? { borrowedItems } : {}),
    };

    /* =================================================
       SAVE SALES
    ================================================= */

    let salesList = getData(salesStorageKey, []);

    salesList.unshift(sale);

    setData(salesStorageKey, salesList);
    if (priorAdvanceAmount > 0 && reservedOrder) {
      saveDebtPayment({
        id: `RES-${reservedOrder.id}-${sale.id}`,
        saleId: sale.id,
        sourceOrderId: reservedOrder.id,
        customer: trimmedName,
        customerName: trimmedName,
        amount: priorAdvanceAmount,
        method: reservedOrder.advancePaymentMethod === "card" ? "Karta" : "Naqd",
        receivingCard: reservedOrder.advanceReceivingCard || null,
        cardLast4: reservedOrder.advanceReceivingCard?.number?.slice(-4) || "",
        createdAt: reservedOrder.advancePaymentDate || reservedOrder.updatedAt || now.toISOString(),
      });
    }

    /* =================================================
       UPDATE PRODUCTS STOCK
    ================================================= */

    const updatedProducts = currentProducts.map((p) => {
      const productLines = cart.filter((item) => String(item.id) === String(p.id));
      const purchasedQty = productLines.reduce((sum, item) => sum + Number(item.qty), 0);
      if (purchasedQty <= 0) return p;
      const defectLines = productLines.filter((item) => item.isDefectSale);
      const normalQuantity = productLines.filter((item) => !item.isDefectSale).reduce((sum, item) => sum + Number(item.qty), 0);
      const defectiveQuantity = defectLines.reduce((sum, item) => sum + Number(item.qty), 0);
      const borrowedQuantity = borrowedByProduct.get(String(p.id)) || 0;
      if (!defectiveQuantity) return { ...p, stock: Math.max(0, Number(p.stock) - (normalQuantity - borrowedQuantity)) };
      const soldByDefect = new Map();
      defectLines.forEach((item) => soldByDefect.set(String(item.defectId), (soldByDefect.get(String(item.defectId)) || 0) + Number(item.qty)));
      const updatedDefects = (Array.isArray(p.defects) ? p.defects : []).map((defect, index) => {
        const id = String(defect.id || `${p.id}-defect-${index}`);
        const quantity = Math.max(0, Number(defect.quantity || 0) - (soldByDefect.get(id) || 0));
        const unitPrice = Number(defect.unitPrice ?? defect.price ?? p.price ?? p.cost ?? 0);
        return { ...defect, quantity, total: quantity * unitPrice };
      }).filter((defect) => Number(defect.quantity) > 0);
      return {
        ...p,
        stock: Math.max(0, Number(p.stock) - (purchasedQty - borrowedQuantity)),
        defectiveStock: Math.max(0, Number(p.defectiveStock || 0) - defectiveQuantity),
        defects: updatedDefects,
      };
    });

    saveProducts(updatedProducts);
    setProductList(updatedProducts);
    if (activeReservationOrderId) {
      removeOrder(activeReservationOrderId);
      setActiveReservationOrderId(null);
    }
    finishMergedDrafts();
    setCompletedSale(sale);
    } catch {
      paymentSubmittingRef.current = false;
      setPaymentError("To'lovni saqlab bo'lmadi. Qayta urinib ko'ring.");
      return;
    }

    /* =================================================
       SHOW SUCCESS
    ================================================= */

    setPaidAmount(priorAdvanceAmount + amount);
    setPaymentComplete(true);
    setShowPaymentAnimation(true);
    if (paymentSoundRef.current) {
      paymentSoundRef.current.currentTime = 0;
      paymentSoundRef.current.play().catch(() => {});
    }
    setPaymentError("");
    clearTimeout(paymentTimerRef.current);
    paymentTimerRef.current = setTimeout(() => {
      setShowPaymentAnimation(false);
      setReceiptOpen(true);
    }, 2000);
  };

  /* =====================================================
     NEW SALE
  ===================================================== */

  const handleNewSale = () => {
    const closeFinishedSaleTab = !orderMode && Boolean(completedSale);
    setActiveReservationOrderId(null);
    setCompletedSale(null);
    clearTimeout(paymentTimerRef.current);
    if (paymentSoundRef.current) {
      paymentSoundRef.current.pause();
      paymentSoundRef.current.currentTime = 0;
    }
    paymentSubmittingRef.current = false;
    if (productsGridRef.current) productsGridRef.current.scrollTop = 0;
    setCart([]);

    setCustomerName("");
    setCustomerPhone("");
    setCustomerError("");
    setDeliveryAddress("");
    setDeliveryDate(todayForDateInput());
    setDeliveryDateSelected(false);
    setAddresses([]);
    setSelectedAddressId(null);
    setAddressConfirmed(false);
    setAddressError("");

    setGlobalDiscount(0);

    setReceiptOpen(false);

    setReceiptNumber("");
    setReceiptDate("");

    setPaymentOpen(false);
    setPaymentComplete(false);
    setShowPaymentAnimation(false);
    setPaymentAmount("");
    setPaymentMethod("cash");
    setSelectedCardId("");
    setPaymentError("");
    setPaidAmount(0);
    if (orderMode) onOrderSaleComplete?.();
    else if (closeFinishedSaleTab) onSaleComplete?.();
  };

  // Valyuta tanlash (UZS / USD / 1$) — "Buyurtma" oynasining sarlavhasida turadi.
  const currencyControl = saleCurrency && onSaleCurrencyChange ? (() => {
            const effectiveRate = tabUsdRate || getStoredUsdRate();
            const rateText = effectiveRate ? Number(effectiveRate).toLocaleString("en-US", { maximumFractionDigits: 2 }) : "";
            return (
              <div className="pos-sale-currency" role="group" aria-label={tx("Shu mijoz uchun valyuta")} title={tx("Shu mijoz oynasi uchun valyuta")}>
                {["UZS", "USD"].map((code) => (
                  <button
                    key={code}
                    type="button"
                    className={saleCurrency === code ? "is-active" : ""}
                    aria-pressed={saleCurrency === code}
                    onClick={(event) => { if (code === "USD" && saleCurrency !== "USD") { saleRateOriginRef.current = event.currentTarget; setSaleRateDialogOpen(true); } else onSaleCurrencyChange(code); }}
                  >{code}</button>
                ))}
                <button
                  type="button"
                  className="pos-sale-currency-rate"
                  onClick={(event) => { saleRateOriginRef.current = event.currentTarget; setSaleRateDialogOpen(true); }}
                  title={rateText ? `1$ = ${rateText} ${tx("so'm")} · ${tx(tabUsdRate ? "shu oyna kursi" : "asosiy kurs")}` : tx("Dollar kursini kiriting")}
                  aria-label={tx("Dollar kursi")}
                >1$</button>
              </div>
            );
  })() : null;

  /* =====================================================
     CART PROPS
  ===================================================== */

  const cartPanelProps = {
    cart,
    reservationMode: orderMode,
    allowReservationCheckout: orderMode,

    customerName,
    setCustomerName,
    customerSuggestions: readPosCustomerSuggestions(customerStorageKey, salesStorageKey, customerName, customerPhone),
    selectCustomer: (customer) => {
      setCustomerName(capitalizeCustomerName(customer.name));
      setCustomerPhone(phoneDigits(customer.phone));
      setCustomerError("");
    },

    customerPhone,
    setCustomerPhone,

    addresses,
    selectedAddressId,
    setSelectedAddressId,
    addDeliveryAddress,
    confirmDeliveryAddresses,
    moveItemToAddress,

    deliveryAddress,
    setDeliveryAddress,
    addressConfirmed,
    setAddressConfirmed,
    addressError,
    setAddressError,

    updateQty,
    setExactQty,
    removeItem,
    clearCart,

    globalDiscount,
    setGlobalDiscount,

    subtotal,
    discountAmt,
    discountPercent,
    markupAmount,
    isCustomTotal,
    onTotalChange: changeTotal,
    total,
    costTotal,
    onPrintList: downloadCartList,
    onItemPriceChange: setItemPrice,
    onItemTotalChange: setItemTotal,
    currencyControl,
    onAddDraft: orderMode ? undefined : () => setDraftPickerOpen(true),
    draftCount: draftPickerRows.length,

    handleCheckout,
    anonymousSale,
    handleOpenReceipt,
    onSaveDraft: requestSaveSaleDraft,
    onReserveOrder: requestSaveOrder,

    customerError,
    customerFieldErrors,
    paymentOpen,
    paymentAmount,
    previouslyPaidAmount,
    setPaymentAmount,
    paymentMethod,
    setPaymentMethod,
    selectedCardId,
    setSelectedCardId,
    debtDueDate,
    setDebtDueDate,
    deliveryDate,
    setDeliveryDate,
    deliveryDateSelected,
    setDeliveryDateSelected,
    paymentError,
    setPaymentError,
    paymentComplete,
    paidAmount,
    confirmPayment,
    closePayment,
  };

  /* =====================================================
     RETURN
  ===================================================== */

  return (
    <div ref={posContainerRef} className={`pos-container pos-split-layout${compactCart ? " pos-compact" : ""}`}>
      {quickAddProduct && (
        <ProductQuickAddModal
          product={{ ...quickAddProduct, stock: availableStock(quickAddProduct) }}
          allowBeyondStock={allowBorrow && !isDefectSale && !quickAddProduct.defectId}
          suppliers={suppliers}
          quantity={quickAddQuantity}
          onQuantityChange={setQuickAddQuantity}
          onAdd={confirmQuickAdd}
          defectRows={quickAddProduct.defectId ? null : defectSaleRows(quickAddProduct)}
          initialDefectId={quickAddInitialDefectId}
          onClose={closeQuickAdd}
        />
      )}

      {/* =================================================
          PRODUCTS SECTION
      ================================================= */}

      <div className="pos-products-section" inert={paymentOpen || (compactCart && cartWindowOpen)}>

        <div className="pos-header">
          <h1 className="pos-title">
            {saleSection ? tx(saleSection) : headingText ? tx(headingText) : tx(text(
              "title",
              orderMode ? "Yangi buyurtma" : "Yangi Sotuv"
            ))}
          </h1>

          <p className="pos-subtitle">
            {tx(text(
              "subtitle",
              orderMode ? "Mahsulotlarni tanlang, mijozni belgilang va buyurtmani band qiling" : "Mahsulot tanlang va savatchaga qo'shing"
            ))}
          </p>
          {addresses.length > 1 && selectedAddressId && (
            <div style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: "var(--brand)" }}>
              {tx("Mahsulotlar tanlangan manzil uchun qo'shiladi: ")}
              {tx(addresses.find((address) => address.id === selectedAddressId)?.name || "")}
            </div>
          )}
        </div>

        {/* SEARCH */}

        <div className="pos-search-wrapper">

          <div className="pos-search-box">
            <FiSearch
              size={18}
              className="pos-search-icon"
            />

            <input
              type="text"
              value={search}
              onChange={(e) =>
                setSearch(
                  e.target.value.replace(/(^|\s)(\S)/g, (_, space, letter) => space + letter.toLocaleUpperCase("uz-UZ"))
                )
              }
              placeholder={tx("Mahsulot qidirish...")}
              className="pos-search-input"
              style={{
                outline: "none",
              }}
            />
          </div>

          <SalesProductFilter products={saleProducts} value={categoryFilter} onChange={setCategoryFilter} placeholder="Kategoriya..." />
        </div>

        {/* =================================================
            PRODUCTS
        ================================================= */}

        <div className="pos-products-grid" ref={productsGridRef} tabIndex={0} aria-label={tx("Mahsulotlar ro'yxati")}>

          {visibleProducts.length === 0 ? (
            <div className="pos-no-results">

              <FiSearch size={30} />

              <p>{tx(isDefectSale ? "Brak mahsulot topilmadi" : "Mahsulot topilmadi")}</p>

            </div>
          ) : (
            visibleProducts.map((p) => {

              const inCart =
                cart.find(
                  (c) =>
                    c.id === p.id && (isDefectSale ? c.defectId === p.defectId : !c.defectId)
                );

              const productAvailable = availableStock(p);
              const productId = String(p.id);
              const productReserved = isDefectSale
                ? reservedDefectQuantity(productId, p.defectId)
                : Number(reservedStock.good?.[productId] || 0) + Number(reservedStock.defective?.[productId] || 0);
              const isOutOfStock = productAvailable === 0;
              // Sotish mumkin bo'lgan braklar soni (mahsulot oynasidagi "Brak qo'shish" bilan bir xil hisob).
              const defectCount = isDefectSale ? 0 : defectSaleRows(p).reduce((sum, row) => sum + Math.max(0, Math.floor(Number(row.defectLotQuantity) || 0)), 0);
              // Karta faqat yaroqli ham, brak ham tugaganda xiralashadi; brak qolgan bo'lsa asl rangida turadi.
              const isFullyOut = isOutOfStock && defectCount === 0;

              return (
                <div
                  key={isDefectSale ? `${p.id}-${p.defectId}` : p.id}
                  onClick={() => openQuickAdd(p)}
                  className={`product-card ${inCart
                    ? "in-cart"
                    : ""
                    } ${isFullyOut
                      ? "out-of-stock"
                      : ""
                    }`}
                  role="button"
                  tabIndex={0}
                  aria-label={tx(`${p.name} tafsilotlarini ochish`)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      openQuickAdd(p);
                    }
                  }}
                >

                  <div className="product-card-body">

                    <div className="pos-product-head">
                      <div className="product-name">
                        <span className="pos-product-label">{tx("Nomi:")}</span> {p.name}
                      </div>
                      <div className="pos-product-stock-stack">
                        <span className={`pos-product-stock ${productAvailable < 5 ? "low-stock" : ""}`}>
                          {tx(isOutOfStock ? "Tugagan" : isDefectSale ? `Brak qoldig'i: ${productAvailable} dona` : `Qoldiq: ${productAvailable} dona`)}
                        </span>
                        {defectCount > 0 && <span className="pos-product-defects">{tx("Brak")}: {defectCount.toLocaleString("uz-UZ")} {tx("dona")}</span>}
                        {productReserved > 0 && <span className="pos-product-reserved">{tx("Band qilingan")}: {tx(productReserved)} {tx("dona")}</span>}
                      </div>
                    </div>

                    {isDefectSale ? <div className="product-category"><span className="pos-product-label">{tx("Brak holati:")}</span> {tx(p.defectStatus || "Brak")}</div> : <div className="product-category"><span className="pos-product-label">{tx("Kategoriya:")}</span> {p.category ? tx(p.category) : tx("Ko'rsatilmagan")}</div>}
                    <div className="pos-product-meta">{isDefectSale ? [p.defectReason && `${tx("Sabab:")} ${p.defectReason}`, p.brand && `${tx("Brend:")} ${p.brand}`, p.sku && `SKU: ${p.sku}`].filter(Boolean).join(" · ") : [p.brand && `${tx("Brend:")} ${p.brand}`, p.sku && `SKU: ${p.sku}`].filter(Boolean).join(" · ")}</div>

                    <div className="product-footer">

                      <span className="product-price"><span className="pos-product-label">{tx(isDefectSale ? "Brak narxi:" : "Narxi:")}</span> {formatCurrency(isDefectSale ? p.defectPrice : p.price)}</span>

                    </div>

                    <button
                      type="button"
                      className="pos-product-add-btn"
                      onClick={(event) => {
                        event.stopPropagation();
                        openQuickAdd(p);
                      }}
                    >
                      <FiShoppingCart size={17} />{tx(isDefectSale ? "Brakni savatga qo'shish" : "Savatga qo'shish")}</button>

                  </div>

                </div>
              );
            })
          )}

        </div>

      </div>

      <button
        ref={cartToggleRef}
        type="button"
        className="pos-cart-launcher"
        onClick={() => onCartWindowChange?.(true)}
        aria-expanded={cartWindowOpen}
        aria-controls="pos-cart-window"
        inert={compactCart && cartWindowOpen}
      >
        <FiShoppingCart size={22} />
        <span>{tx("Savatcha ")}<small>({tx(cartProductCount)})</small></span>
        <strong>{formatCurrency(total)}</strong>
      </button>

      <div
        id="pos-cart-window"
        className={"pos-cart-window" + (cartWindowOpen ? " is-open" : "") + (paymentOpen ? " is-paying" : "")}
        role={compactCart ? "region" : undefined}
        aria-label={tx(compactCart ? "Savatcha va buyurtma" : undefined)}
      >
        <div className="pos-cart-window-body" ref={cartWindowBodyRef}>
          <CartPanelContent {...cartPanelProps} hideSaveDraftButton={hideSaveDraftButton} />
        </div>
      </div>

      {/* =================================================
          ADD / EDIT PRODUCT MODAL
      ================================================= */}

      {saleRateDialogOpen && onSaleCurrencyChange && (
        <LocalUsdRateDialog
          initialRate={tabUsdRate || getStoredUsdRate()}
          origin={saleRateOriginRef.current}
          description="Bu kurs faqat shu mijoz oynasi va shu sotuv uchun ishlatiladi. Asosiy kurs o'zgarmaydi."
          onConfirm={({ rate }) => { onSaleCurrencyChange("USD", rate); setSaleRateDialogOpen(false); }}
          onClose={() => setSaleRateDialogOpen(false)}
        />
      )}

      {isModalOpen && (
        createPortal(
        <div className="crm-content-modal pos-container">

          <div
            className="pos-modal-content"
            style={{
              borderRadius: "16px",
              boxShadow:
                "0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)",
            }}
          >

            <h2 className="pos-modal-title">

              {tx(editingProduct
                ? "Mahsulotni tahrirlash"
                : "Yangi mahsulot qo'shish")}

            </h2>

            <form
              onSubmit={
                handleSaveProduct
              }
              className="pos-modal-form"
            >

              <div className="form-group">

                <label>{tx("Nomi")}</label>

                <input
                  type="text"
                  required
                  value={
                    formData.name
                  }
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      name: e.target
                        .value,
                    })
                  }
                  placeholder={tx("Mahsulot nomi")}
                  className="modal-input"
                  style={{
                    outline: "none",
                  }}
                />

              </div>

              <div className="form-group">

                <label>{tx("Narxi (so'm)")}</label>

                <input
                  type="number"
                  required
                  min="0"
                  value={moneyInputValue(formData.price, false)}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      price: String(toBaseMoney(e.target.value)),
                    })
                  }
                  placeholder={tx("10000")}
                  className="modal-input"
                  style={{
                    outline: "none",
                  }}
                />

              </div>

              <div className="form-group">

                <label>{tx("Soni (dona)")}</label>

                <input
                  type="number"
                  min="0"
                  value={
                    formData.stock
                  }
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      stock: e.target
                        .value,
                    })
                  }
                  placeholder={tx("10")}
                  className="modal-input"
                  style={{
                    outline: "none",
                  }}
                />

              </div>

              <div className="modal-buttons">

                <button
                  type="button"
                  onClick={
                    closeProductModal
                  }
                  className="modal-btn cancel"
                >{tx("Bekor qilish")}</button>

                <button
                  type="submit"
                  className="modal-btn save"
                >{tx("Saqlash")}</button>

              </div>

            </form>

          </div>

        </div>,
        document.getElementById("main-modal-root")
      )
      )}

      {/* =================================================
          DELETE MODAL
      ================================================= */}

      {deleteModalOpen && (
        createPortal(
        <div className="crm-content-modal pos-container">

          <div
            className="pos-modal-content delete-confirm-box"
            style={{
              borderRadius: "16px",
              boxShadow:
                "0 20px 25px -5px rgba(0, 0, 0, 0.1)",
            }}
          >

            <div className="pos-delete-icon-wrap">
              <FiAlertTriangle
                size={32}
              />
            </div>

            <h2>{tx("O'chirishni tasdiqlang")}</h2>

            <p>{tx("Haqiqatan ham ushbu mahsulotni o'chirmoqchimisiz?")}</p>

            <div className="modal-buttons delete-modal-btns">

              <button
                type="button"
                onClick={
                  cancelDeleteProduct
                }
                className="modal-btn cancel"
              >{tx("Yo'q")}</button>

              <button
                type="button"
                onClick={
                  confirmDeleteProduct
                }
                className="modal-btn delete-confirm"
              >{tx("Ha, o'chirish")}</button>

            </div>

          </div>

        </div>,
        document.getElementById("main-modal-root")
      )
      )}

      {/* =================================================
          RECEIPT MODAL
      ================================================= */}

      {receiptOpen && createPortal(
        <div
          className="receipt-modal-overlay"
          id="receipt-modal"
        >

          <div className="receipt-modal">

            {/* HEADER */}

            <div className="receipt-modal-header">

              <div>
                <h2>{tx("Chek")}</h2>

                <span>{tx("Sotuv cheki")}</span>
              </div>

              <button
                type="button"
                onClick={
                  handleCloseReceipt
                }
                className="receipt-close-btn"
              >
                <FiX size={20} />
              </button>

            </div>

            {/* =================================================
                PRINT PAPER
            ================================================= */}

            <div
              className="receipt-paper"
              id="receipt-print"
            >

              <div className="receipt-shop-header">

                <BrandMark size={46} className="receipt-shop-logo" />

                <h1>{companyName}</h1>

                <p>{tx("Sotuv cheki")}</p>

                <div className="receipt-line" />

              </div>

              {/* DATE */}

              <div className="receipt-meta">

                <div>
                  <span>{tx("Chek raqami")}</span>

                  <strong>
                    {completedSale?.receiptNumber || receiptNumber}
                  </strong>
                </div>

                <div>
                  <span>{tx("Sana")}</span>

                  <strong>
                    {tx(completedSale?.formattedDate || receiptDate)}
                  </strong>
                </div>

              </div>

              {/* CUSTOMER */}

              <div className="receipt-customer">

                <div className="receipt-section-title">
                  <FiUser size={15} />
                  <span>{tx("Mijoz")}</span>
                </div>

                <div className="receipt-customer-row">

                  <span>{tx("Ism:")}</span>

                  <strong>
                    {completedSale?.customerName || customerName || tx("Ko'rsatilmagan")}
                  </strong>

                </div>

                <div className="receipt-customer-row">

                  <span>{tx("Telefon:")}</span>

                  <strong>
                    {tx(completedSale?.customerPhone || (customerPhone ? `+998 ${formatUzPhone(customerPhone)}` : "Ko'rsatilmagan"))}
                  </strong>

                </div>

                {receiptAddressRows.map(({ address, deliveryDate }, index) => (
                  <div className="receipt-customer-row receipt-address-row" key={`${index}-${address}`}>
                    <span>{tx("Yetkazish manzili")}{receiptAddressRows.length > 1 ? ` ${index + 1}` : ""}:</span>
                    <strong>{address}{deliveryDate ? <small style={{ display: "block", fontWeight: 500 }}>{tx("Yetkazib berish sanasi")}: {deliveryDate.split("-").reverse().join(".")}</small> : null}</strong>
                  </div>
                ))}
              </div>

              <div className="receipt-line" />

              {/* PRODUCTS */}

              <div className="receipt-products">

                <div className="receipt-products-title">{tx("Mahsulotlar")}</div>

                {(completedSale?.items || cart).map(
                  (item, index) => (
                    <div
                      key={item.cartKey || `${item.id}:${index}`}
                      className="receipt-product"
                    >

                      <div className="receipt-product-top">

                        <span className="receipt-product-number">
                          {tx(index + 1)}.
                        </span>

                        <strong>
                          {item.name}
                        </strong>

                      </div>

                      <div className="receipt-product-bottom">

                        {item.isDefectSale && <span style={{ color: "var(--danger)" }}>{tx("Brak")}{item.defectStatus && item.defectStatus !== "Brak" ? ` · ${tx(item.defectStatus)}` : ""}{item.defectReason ? ` · ${tx(item.defectReason)}` : ""}</span>}

                        <span>
                          {Number(item.qty || 0).toLocaleString("uz-UZ")} {tx("dona")} ×{" "}
                          {formatCurrency(item.price)}</span>

                        <strong>
                          {formatCurrency((
                            Number(
                              item.price
                            ) *
                            Number(
                              item.qty
                            )
                          ))}</strong>

                      </div>

                    </div>
                  )
                )}

              </div>

              <div className="receipt-line" />

              {/* TOTALS */}

              <div className="receipt-summary">

                <div className="receipt-summary-row">

                  <span>{tx("Mahsulotlar jami")}</span>

                  <strong>
                    {formatCurrency(completedSale?.subtotal ?? subtotal)}</strong>

                </div>

                {(completedSale?.discountAmount ?? discountAmt) > 0 && (
                  <div className="receipt-summary-row discount">

                    <span>{tx("Chegirma")}
                      {(completedSale?.discountPercent ?? discountPercent) > 0 && ` (${completedSale?.discountPercent ?? discountPercent}%)`}
                    </span>

                    <strong>
                      -{formatCurrency(completedSale?.discountAmount ?? discountAmt)}</strong>

                  </div>
                )}

                {(completedSale ? Number(completedSale.markupAmount) || 0 : markupAmount) > 0 && (
                  <div className="receipt-summary-row">
                    <span>{tx("Qo'shimcha")}</span>
                    <strong>+{formatCurrency(completedSale ? completedSale.markupAmount : markupAmount)}</strong>
                  </div>
                )}

                <div className="receipt-total-row">

                  <span>{tx("JAMI TO'LOV")}</span>

                  <strong>
                    {formatCurrency(completedSale?.total ?? total)}</strong>

                </div>

              </div>

              <div className="receipt-line" />

              <ReceiptPaymentDetails sale={completedSale} />

              {/* FOOTER */}

              <div className="receipt-footer">

                <p>{tx("Xaridingiz uchun rahmat!")}</p>

                <span>{companyName}</span>

              </div>

            </div>

            {/* =================================================
                RECEIPT BUTTONS
            ================================================= */}

            {completedSale && (
              <label className="receipt-auto-a4">
                <input
                  type="checkbox"
                  checked={autoPrintA4}
                  onChange={(event) => { setAutoPrintA4(event.target.checked); setSaleA4AutoPrint(event.target.checked); }}
                />
                <span>{tx("To'lovdan keyin A4 hujjatni avtomatik chiqarish")}</span>
              </label>
            )}

            <div className="receipt-modal-actions has-a4">

              <button
                type="button"
                onClick={
                  handleCloseReceipt
                }
                className="receipt-action-close"
              >{tx("Yopish")}</button>

              {completedSale && (
                <button
                  type="button"
                  onClick={() => printSaleDocument(completedSale)}
                  className="receipt-action-a4"
                  title={tx("A4 varaqqa chiqarish (PDF)")}
                >
                  <FiFileText size={17} />{tx("PDF chiqarish (A4)")}</button>
              )}

              <button
                type="button"
                onClick={
                  handlePrintReceipt
                }
                className="receipt-action-print"
              >
                <FiPrinter
                  size={17}
                />{tx("Chekni chiqarish")}</button>

            </div>

          </div>

        </div>,

        document.getElementById("main-modal-root") || document.body
      )}

      {showPaymentAnimation && createPortal(
        <PaymentSuccessAnimation
          amount={paidAmount}
          remainingDebt={completedSale ? Math.max(0, Number(completedSale.debtBalance) || 0) : Math.max(0, Math.round(total) - paidAmount)}
        />,
        document.getElementById("main-modal-root") || document.body
      )}

      <Modal contentOnly open={reserveConfirmOpen} onClose={() => setReserveConfirmOpen(false)} title="Band qilishni tasdiqlang" subtitle="Mahsulotlar buyurtma uchun band qilinadi" icon={FiBookmark} width={480}>
        <div className="pos-save-draft-summary">
          <div><span>{tx("Mijoz")}</span><strong>{customerName.trim() || tx("Ismsiz")}</strong></div>
          <div><span>{tx("Telefon")}</span><strong>{customerPhone ? `+998 ${formatUzPhone(customerPhone)}` : "Kiritilmagan"}</strong></div>
          <div><span>{tx("Savdo ochilgan vaqt")}</span><strong>{new Intl.DateTimeFormat("uz-UZ", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" }).format(new Date(draftOpenedAt || Date.now()))}</strong></div>
          <div><span>{tx("Mahsulotlar")}</span><strong>{cartProductCount}{tx("xil ·")}{cart.reduce((sum, item) => sum + Number(item.qty || 0), 0)}{tx("dona")}</strong></div>
          <div className="pos-save-draft-total"><span>{tx("Jami")}</span><strong>{formatCurrency(total)}</strong></div>
          <label className="pos-reservation-advance"><span>{tx("Oldindan to‘lov summasi")} · {tx("ixtiyoriy")}</span><div><input className="input-base" type="text" inputMode="numeric" value={advancePayment === "" ? "" : moneyInputValue(advancePayment, true)} onChange={(event) => { const digits = event.target.value.replace(/\D/g, ""); const amount = digits ? toBaseMoney(digits) : ""; setAdvancePayment(amount === "" ? "" : String(Math.min(Math.round(total), amount))); }} placeholder="0" /><em>{getCurrencySettings().code === "USD" ? "USD" : tx("so‘m")}</em></div></label>
          {toBaseMoney(advancePayment) > 0 && <>
            <div className="pos-reservation-payment-preview"><span>{tx("Qabul qilinadigan oldindan to‘lov")}</span><strong>{formatCurrency(Math.min(Math.round(total), toBaseMoney(advancePayment)))}</strong></div>
            <fieldset className="pos-reservation-method"><legend>{tx("To‘lov usuli")}</legend><div>
              <button type="button" className={advancePaymentMethod === "cash" ? "is-active" : ""} aria-pressed={advancePaymentMethod === "cash"} onClick={() => setAdvancePaymentMethod("cash")}>{tx("Naqd")}</button>
              <button type="button" className={advancePaymentMethod === "card" ? "is-active" : ""} aria-pressed={advancePaymentMethod === "card"} onClick={() => setAdvancePaymentMethod("card")}>{tx("Karta")}</button>
            </div></fieldset>
            {advancePaymentMethod === "card" && <ReceivingCardSelect value={selectedAdvanceCardId} onChange={setSelectedAdvanceCardId} />}
          </>}
        </div>
        <div className="pos-save-draft-actions">
          <button type="button" onClick={() => setReserveConfirmOpen(false)}>{tx("Bekor qilish")}</button>
          <button type="button" onClick={() => { setReserveConfirmOpen(false); requestSaveOrder(true); }}>{tx("Band qilishni tasdiqlash")}</button>
        </div>
      </Modal>

      <Modal contentOnly open={draftPickerOpen} onClose={() => setDraftPickerOpen(false)} title="Qoralamadan qo'shish" subtitle="Tanlangan qoralamadagi tovarlar shu mijozning savatchasiga qo'shiladi" icon={FiBookmark} width={560}>
        <div className="pos-draft-picker">
          {draftPickerRows.map(({ draft, own }) => <button type="button" key={draft.id} onClick={() => addDraftToCart(draft)}>
            <span><strong>{draft.customerName || tx("Mijoz ko'rsatilmagan")}{own && <em>{tx("Shu mijoz")}</em>}</strong>
              <small>{draft.cart.map((item) => `${item.name} × ${item.qty}`).join(", ")}</small></span>
            <b>{formatCurrency(cartTotals(draft.cart, draft.globalDiscount, draft.customTotal).total)}</b>
          </button>)}
          {!draftPickerRows.length && <p>{tx("Saqlangan qoralama yo'q")}</p>}
        </div>
      </Modal>

      <Modal contentOnly open={saveDraftOpen} onClose={() => setSaveDraftOpen(false)} title="Sotuvni saqlashni tasdiqlang" subtitle="Savat keyin davom ettirish uchun Qoralamaga saqlanadi" icon={FiShoppingCart} width={480}>
        <div className="pos-save-draft-summary">
          <div><span>{tx("Mijoz")}</span><strong>{customerName.trim() || tx("Ismsiz")}</strong></div>
          <div><span>{tx("Telefon")}</span><strong>{customerPhone ? `+998 ${formatUzPhone(customerPhone)}` : "Kiritilmagan"}</strong></div>
          <div><span>{tx("Savdo ochilgan vaqt")}</span><strong>{new Intl.DateTimeFormat("uz-UZ", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tashkent" }).format(new Date(draftOpenedAt || Date.now()))}</strong></div>
          <div><span>{tx("Mahsulotlar")}</span><strong>{cartProductCount}{tx("xil ·")}{cart.reduce((sum, item) => sum + Number(item.qty || 0), 0)}{tx("dona")}</strong></div>
          <div className="pos-save-draft-total"><span>{tx("Jami")}</span><strong>{formatCurrency(total)}</strong></div>
        </div>
        <div className="pos-save-draft-actions">
          <button type="button" onClick={() => setSaveDraftOpen(false)}>{tx("Bekor qilish")}</button>
          <button type="button" onClick={confirmSaveSaleDraft}>{tx("Ha, saqlash")}</button>
        </div>
      </Modal>

    </div>
  );
}
