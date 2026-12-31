import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Mic,
  MicOff,
  X,
  Search,
  Check,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Layers,
  Loader2,
  Plus,
  Trash2,
  Camera,
  Image as ImageIcon,
  ChevronDown,
  Info,
  Calendar,
  Building,
} from 'lucide-react';
import { apiClient } from '@/api/client';
import { uploadFileSmart } from '@/utils/fileUpload';
import {
  dprApi,
  type CreateDprData,
  type DprConsumptionPayload,
} from '@/api/dpr';
import { milestonesApi, type Milestone } from '@/api/milestones';

interface SiteInventoryItem {
  id: string;
  material_id: string;
  name: string;
  category?: string;
  unit: string;
  quantity: number;
  siteName?: string;
}

interface ConsumedMaterialItem {
  material_id: string;
  name: string;
  unit: string;
  available_quantity: number;
  quantity: number;
  is_approved: boolean;
  source: 'explicit' | 'inferred' | 'manual';
  notes?: string;
}

interface UnmatchedMaterialItem {
  material_name: string;
  quantity?: number;
  unit?: string;
  reason: string;
  mapped_material_id?: string;
}

interface SmartDprModalProps {
  isOpen: boolean;
  onClose: () => void;
  projectId?: string;
  sites: Array<{ id: string; name: string; project_id: string }>;
  milestones?: Milestone[];
  initialMilestone?: Milestone | null;
  onSuccess: () => void;
}

/**
 * Client-side deduplication of stuttered words and phrases in speech text.
 */
function deduplicateStutteredText(raw: string): string {
  let text = raw;
  text = text.replace(/\b(\w+)(?:\s+\1)+\b/gi, '$1');
  let prev = '';
  let iters = 0;
  while (prev !== text && iters < 8) {
    prev = text;
    text = text.replace(/\b([a-zA-Z0-9]+(?:\s+[a-zA-Z0-9]+){0,3})\s+\1\b/gi, '$1');
    iters++;
  }

  const words = text.split(/\s+/);
  if (words.length > 6) {
    for (let windowSize = Math.min(5, Math.floor(words.length / 2)); windowSize >= 3; windowSize--) {
      const prefix = words.slice(0, windowSize).join(' ').toLowerCase();
      const restText = words.slice(windowSize).join(' ').toLowerCase();
      const restartIdx = restText.indexOf(prefix);
      if (restartIdx !== -1) {
        const wordsBeforeRestart = restText.slice(0, restartIdx).split(/\s+/).filter(Boolean).length;
        text = words.slice(windowSize + wordsBeforeRestart).join(' ');
        break;
      }
    }
  }

  text = text.replace(/\s{2,}/g, ' ');
  return text.trim();
}

function normalizeSpokenNumbers(raw: string): string {
  let text = raw;

  const numberWords: Record<string, string> = {
    zero: '0',
    one: '1',
    two: '2',
    three: '3',
    four: '4',
    five: '5',
    six: '6',
    seven: '7',
    eight: '8',
    nine: '9',
    ten: '10',
    twenty: '20',
    thirty: '30',
    forty: '40',
    fifty: '50',
    sixty: '60',
    seventy: '70',
    eighty: '80',
    ninety: '90',
    hundred: '100',
    thousand: '1000',
    // Hindi
    ek: '1',
    do: '2',
    teen: '3',
    char: '4',
    paanch: '5',
    panch: '5',
    chhe: '6',
    che: '6',
    saat: '7',
    sat: '7',
    aath: '8',
    ath: '8',
    nau: '9',
    das: '10',
    gyarah: '11',
    barah: '12',
    pandrah: '15',
    bees: '20',
    pachas: '50',
    sau: '100',
    hazaar: '1000',
    hazar: '1000',
  };

  for (const [word, digit] of Object.entries(numberWords)) {
    text = text.replace(new RegExp(`\\b${word}\\b`, 'gi'), digit);
  }

  text = text.replace(/\b(?:force|forth|fourth)\s+(?=(?:sofa|cement|bag|brick|door|window|box|ton|truck|worker|labour|labor|tile|pipe|steel|rebar|sariya|set|pcs|nos|kg|units?|item)\b)/gi, '4 ');
  text = text.replace(/\bforce\s+sofa\b/gi, '4 sofa');
  text = text.replace(/\bfor\s+(?!(?:today|tomorrow|delay|work|inspection|approval)\b)(?=[a-zA-Z])/gi, '4 ');
  text = text.replace(/\b(?:to|too)\s+(?=(?:sofa|cement|bag|brick|door|window|box|ton|truck|worker|labour|labor|tile|pipe|steel|rebar|sariya)\b)/gi, '2 ');
  text = deduplicateStutteredText(text);

  return text.trim();
}

const KNOWN_UNITS_SET = new Set([
  'bags', 'bag', 'tons', 'ton', 'pcs', 'pc', 'nos', 'no', 'kg', 'kgs',
  'cans', 'can', 'trucks', 'truck', 'boxes', 'box', 'brass',
  'litres', 'liters', 'ltr', 'cft', 'sqft', 'sqm', 'meters', 'meter', 'm'
]);

const MATERIAL_SYNONYMS: Record<string, string[]> = {
  steel: ['rebar', 'tmt', 'sariya', 'rod'],
  sariya: ['rebar', 'tmt', 'steel'],
  rebar: ['steel', 'tmt', 'sariya'],
  eent: ['brick', 'bricks', 'red bricks'],
  int: ['brick', 'bricks', 'red bricks'],
  bricks: ['brick', 'eent', 'red bricks'],
  brick: ['bricks', 'eent', 'red bricks'],
  cement: ['opc', 'ppc', 'cement'],
  sofa: ['sofa set'],
};

const STOP_WORDS_SET = new Set([
  'day', 'days', 'today', 'work', 'hours', 'hour', 'workers', 'labour', 'labors',
  'time', 'date', 'floor', 'site', 'update', 'progress', 'completed', 'done',
  'started', 'used', 'consumed', 'we', 'aaj', 'hai', 'lagaya', 'dala', 'lagaye'
]);

function extractMaterialsFromText(
  rawText: string,
  inventory: SiteInventoryItem[]
): {
  matched: ConsumedMaterialItem[];
  unmatched: UnmatchedMaterialItem[];
} {
  if (!rawText || !rawText.trim()) {
    return { matched: [], unmatched: [] };
  }

  const normalized = normalizeSpokenNumbers(rawText);
  const delimited = normalized.replace(/([a-zA-Z])\s+([0-9]+(?:\.[0-9]+)?)\s+([a-zA-Z])/g, '$1 , $2 $3');
  const rawParts = delimited.split(/[,;&|\n]|\b(?:and|aur|plus|along with|as well as|or|ya)\b/gi);

  const parsedClauses: Array<{ qty: number; unit: string; name: string }> = [];
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    const m = trimmed.match(/^([0-9]+(?:\.[0-9]+)?)\s*(?:of\s+)?([a-zA-Z].*)$/i);
    if (m) {
      const qty = parseFloat(m[1]);
      const rest = m[2].trim();
      const words = rest.split(/\s+/);
      let unit = 'units';

      if (words.length > 1 && KNOWN_UNITS_SET.has(words[0].toLowerCase())) {
        unit = words[0].toLowerCase();
        words.shift();
      }

      const itemName = words.join(' ').replace(/\b(?:used|consumed|installed|bought|lagaya|dala)\b/gi, '').trim();
      if (itemName && !STOP_WORDS_SET.has(itemName.toLowerCase())) {
        parsedClauses.push({ qty, unit, name: itemName });
      }
    }
  }

  const matched: ConsumedMaterialItem[] = [];
  const unmatched: UnmatchedMaterialItem[] = [];
  const seenMaterialIds = new Set<string>();

  for (const clause of parsedClauses) {
    const cleanClauseName = clause.name.toLowerCase().trim();
    const synonymVariants = MATERIAL_SYNONYMS[cleanClauseName] || [cleanClauseName];

    let matchedInvItem: SiteInventoryItem | undefined;

    for (const inv of inventory) {
      const invName = inv.name.toLowerCase();
      if (invName === cleanClauseName || synonymVariants.some(s => invName.includes(s))) {
        matchedInvItem = inv;
        break;
      }
    }

    if (!matchedInvItem) {
      for (const inv of inventory) {
        const invName = inv.name.toLowerCase();
        if (invName.includes(cleanClauseName) || cleanClauseName.includes(invName)) {
          matchedInvItem = inv;
          break;
        }
      }
    }

    if (matchedInvItem) {
      if (!seenMaterialIds.has(matchedInvItem.material_id)) {
        seenMaterialIds.add(matchedInvItem.material_id);
        matched.push({
          material_id: matchedInvItem.material_id,
          name: matchedInvItem.name,
          unit: matchedInvItem.unit,
          available_quantity: matchedInvItem.quantity,
          quantity: clause.qty,
          is_approved: true,
          source: 'explicit',
        });
      }
    } else {
      unmatched.push({
        material_name: clause.name,
        quantity: clause.qty,
        unit: clause.unit,
        reason: 'Material not found in site stock inventory.',
      });
    }
  }

  return { matched, unmatched };
}

export default function SmartDprModal({
  isOpen,
  onClose,
  projectId,
  sites,
  milestones,
  initialMilestone,
  onSuccess,
}: SmartDprModalProps) {
  // Form Basic Fields
  const [formSiteId, setFormSiteId] = useState(() => sites[0]?.id || '');
  const [formDate, setFormDate] = useState(() => new Date().toLocaleDateString('en-CA'));
  
  // Single Unified Textarea (serves as both Site Work Report and Executive Summary)
  const [workReport, setWorkReport] = useState('');

  // Milestone Progress State (Universal Area-based tracking)
  const [formMilestoneId, setFormMilestoneId] = useState('');
  const [formWorkCompletedArea, setFormWorkCompletedArea] = useState<number | ''>('');

  const [photos, setPhotos] = useState<string[]>([]);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);

  // Speech Recognition States (100% browser-native Web Speech API, zero AI dependency)
  const [inputMode, setInputMode] = useState<'voice' | 'text'>('text');
  const [speechLang, setSpeechLang] = useState<'en-IN' | 'hi-IN'>('en-IN');
  const [isListening, setIsListening] = useState(false);
  const [speechSupported, setSpeechSupported] = useState(true);
  const [speechError, setSpeechError] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Inventory & Consumptions
  const [siteInventory, setSiteInventory] = useState<SiteInventoryItem[]>([]);
  const [loadingInventory, setLoadingInventory] = useState(false);
  const [inventorySearch, setInventorySearch] = useState('');
  const [inventoryError, setInventoryError] = useState<string | null>(null);
  const [consumedMaterials, setConsumedMaterials] = useState<ConsumedMaterialItem[]>([]);
  const [unmatchedMaterials, setUnmatchedMaterials] = useState<UnmatchedMaterialItem[]>([]);

  // Instant real-time multi-item detection from speech or text input
  const liveDetected = useMemo(() => {
    if (!workReport.trim() || siteInventory.length === 0) {
      return { matched: [], unmatched: [] };
    }
    return extractMaterialsFromText(workReport, siteInventory);
  }, [workReport, siteInventory]);

  const recognitionRef = useRef<any>(null);
  const userWantsListeningRef = useRef(false);
  const currentTextRef = useRef('');
  const restartTimeoutRef = useRef<any>(null);

  const finalizedChunksRef = useRef<string[]>([]);
  const lastProcessedFinalIdxRef = useRef(-1);
  const interimDisplayRef = useRef('');

  useEffect(() => {
    currentTextRef.current = workReport;
  }, [workReport]);

  const [internalMilestones, setInternalMilestones] = useState<Milestone[]>([]);
  const [createdMilestones, setCreatedMilestones] = useState<Milestone[]>([]);
  const [showCreateMilestone, setShowCreateMilestone] = useState(false);
  const [newMsName, setNewMsName] = useState('');
  const [newMsTargetDate, setNewMsTargetDate] = useState(() =>
    new Date(Date.now() + 30 * 86_400_000).toLocaleDateString('en-CA')
  );
  const [newMsTotalArea, setNewMsTotalArea] = useState('');
  const [newMsUnit, setNewMsUnit] = useState('sq ft');
  const [creatingMilestone, setCreatingMilestone] = useState(false);
  const [createMsError, setCreateMsError] = useState<string | null>(null);

  // Load project milestones if not supplied via prop
  useEffect(() => {
    if (milestones && milestones.length > 0) {
      setInternalMilestones(milestones);
      return;
    }
    const currentSite = sites.find((s) => s.id === formSiteId);
    const pId = projectId || currentSite?.project_id;
    if (pId) {
      milestonesApi
        .getAll(pId)
        .then((res) => {
          if (res.data) setInternalMilestones(res.data);
        })
        .catch((err) => console.error('Failed to load milestones in SmartDprModal', err));
    } else {
      setInternalMilestones([]);
    }
  }, [formSiteId, projectId, sites, milestones]);

  const effectiveMilestones = useMemo(() => {
    const base = milestones && milestones.length > 0 ? milestones : internalMilestones;
    if (createdMilestones.length === 0) return base;
    const seen = new Set(base.map((m) => m.id));
    return [...createdMilestones.filter((m) => !seen.has(m.id)), ...base];
  }, [milestones, internalMilestones, createdMilestones]);

  // Initialize site and milestone cleanly (even when switching projects while mounted)
  useEffect(() => {
    if (sites.length > 0 && (!formSiteId || !sites.some((s) => s.id === formSiteId))) {
      setFormSiteId(sites[0].id);
      if (formError === 'Please select a site location.') {
        setFormError(null);
      }
    }
  }, [sites, formSiteId, formError]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setFormDate(new Date().toLocaleDateString('en-CA'));
      setWorkReport('');
      setFormWorkCompletedArea('');
      setPhotos([]);
      setPhotoError(null);
      setFormError(null);
      setConsumedMaterials([]);
      setUnmatchedMaterials([]);
      setInventorySearch('');
      setFormMilestoneId(initialMilestone?.id || '');
      setShowCreateMilestone(false);
      setNewMsName('');
      setNewMsTargetDate(new Date(Date.now() + 30 * 86_400_000).toLocaleDateString('en-CA'));
      setNewMsTotalArea('');
      setNewMsUnit('sq ft');
      setCreateMsError(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialMilestone]);

  useEffect(() => {
    if (initialMilestone) {
      setFormMilestoneId(initialMilestone.id);
    }
  }, [initialMilestone]);

  // Load fresh site & project stock whenever modal opens or site/project changes
  useEffect(() => {
    if (!isOpen) return;
    const currentSite = sites.find((s) => s.id === formSiteId);
    const effectiveProjId = projectId || currentSite?.project_id;
    if (!formSiteId && !effectiveProjId) {
      setSiteInventory([]);
      return;
    }

    let cancelled = false;

    async function fetchInventory() {
      setLoadingInventory(true);
      setInventoryError(null);
      try {
        const res = await dprApi.getSiteInventory(formSiteId, effectiveProjId);
        if (cancelled) return;
        const rows = Array.isArray(res.data) ? res.data : [];
        const items: SiteInventoryItem[] = rows.map((inv: any) => ({
          id: inv.id,
          material_id: inv.material_id,
          name: inv.name || inv.material?.name || 'Unnamed Material',
          category: inv.category || inv.material?.category || '',
          unit: inv.unit || inv.material?.unit || 'units',
          quantity: Number(inv.quantity ?? inv.availableStock ?? 0),
          siteName: inv.site?.name || '',
        }));
        setSiteInventory(items);
      } catch (err: any) {
        if (cancelled) return;
        console.error('Failed to load site inventory:', err);
        setSiteInventory([]);
        setInventoryError(err?.message || 'Failed to load site stock items');
      } finally {
        if (!cancelled) {
          setLoadingInventory(false);
        }
      }
    }

    fetchInventory();
    return () => {
      cancelled = true;
    };
  }, [isOpen, formSiteId, projectId, sites]);

  // Initialize SpeechRecognition on mount
  useEffect(() => {
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      setSpeechSupported(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = speechLang;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event: any) => {
        let currentInterim = '';

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (result.isFinal) {
            if (i > lastProcessedFinalIdxRef.current) {
              const piece = result[0].transcript;
              const cleaned = normalizeSpokenNumbers(piece.trim());
              if (cleaned) {
                finalizedChunksRef.current.push(cleaned);
              }
              lastProcessedFinalIdxRef.current = i;
            }
          } else {
            currentInterim = result[0].transcript;
          }
        }

        const allFinals = finalizedChunksRef.current.join(' ').trim();
        const interimNormalized = currentInterim ? normalizeSpokenNumbers(currentInterim) : '';
        interimDisplayRef.current = interimNormalized;

        const displayText = [allFinals, interimNormalized].filter(Boolean).join(' ');
        const deduped = deduplicateStutteredText(displayText);

        setWorkReport(deduped);
        currentTextRef.current = deduped;
      };

      recognition.onerror = (event: any) => {
        if (event.error === 'no-speech') return;

        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          userWantsListeningRef.current = false;
          setIsListening(false);
          setSpeechError('Microphone permission blocked. Please allow mic access in your browser.');
          return;
        }

        if (event.error === 'audio-capture') {
          userWantsListeningRef.current = false;
          setIsListening(false);
          setSpeechError('No microphone detected. Please check your mic connection.');
          return;
        }

        console.warn('Speech recognition notice:', event.error);
      };

      recognition.onend = () => {
        if (userWantsListeningRef.current) {
          lastProcessedFinalIdxRef.current = -1;
          if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
          restartTimeoutRef.current = setTimeout(() => {
            if (userWantsListeningRef.current && recognitionRef.current) {
              try {
                recognitionRef.current.start();
              } catch (err: any) {
                if (err.name !== 'InvalidStateError') {
                  console.warn('Speech recognition restart notice:', err);
                }
              }
            }
          }, 150);
        } else {
          setIsListening(false);
        }
      };

      recognitionRef.current = recognition;
    } catch (err) {
      console.warn('Could not initialize SpeechRecognition:', err);
      setSpeechSupported(false);
    }

    return () => {
      if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch (_) {}
      }
    };
  }, [speechLang]);

  const toggleSpeechRecognition = async () => {
    if (!speechSupported || !recognitionRef.current) {
      alert('Voice input is unavailable in this browser. Please use keyboard text input instead.');
      return;
    }

    if (isListening) {
      userWantsListeningRef.current = false;
      setIsListening(false);
      if (restartTimeoutRef.current) clearTimeout(restartTimeoutRef.current);
      try {
        recognitionRef.current.stop();
      } catch (_) {}

      const rawText = currentTextRef.current.trim();
      if (rawText) {
        const clientCleaned = deduplicateStutteredText(normalizeSpokenNumbers(rawText));
        setWorkReport(clientCleaned);
        currentTextRef.current = clientCleaned;

        // Auto-match local materials without any AI API call
        const localExtracted = extractMaterialsFromText(clientCleaned, siteInventory);
        if (localExtracted.matched.length > 0) {
          setConsumedMaterials((prev) => {
            const merged = [...prev];
            for (const item of localExtracted.matched) {
              const existingIdx = merged.findIndex((m) => m.material_id === item.material_id);
              if (existingIdx >= 0) {
                merged[existingIdx] = { ...merged[existingIdx], quantity: item.quantity, is_approved: true };
              } else {
                merged.unshift(item);
              }
            }
            return merged;
          });
        }
      }
    } else {
      setSpeechError(null);

      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
        } catch (permErr: any) {
          if (permErr.name === 'NotAllowedError' || permErr.name === 'PermissionDeniedError') {
            setSpeechError('Microphone permission blocked. Please allow mic access in your browser.');
            return;
          }
        }
      }

      try {
        finalizedChunksRef.current = [];
        lastProcessedFinalIdxRef.current = -1;
        interimDisplayRef.current = '';

        if (workReport.trim()) {
          finalizedChunksRef.current = [workReport.trim()];
        }

        userWantsListeningRef.current = true;
        setIsListening(true);
        recognitionRef.current.lang = speechLang;
        recognitionRef.current.start();
      } catch (err: any) {
        if (err.name === 'InvalidStateError') {
          userWantsListeningRef.current = true;
          setIsListening(true);
        } else {
          userWantsListeningRef.current = false;
          setIsListening(false);
          setSpeechError('Could not start microphone. Please try clicking again.');
        }
      }
    }
  };

  // Toggle approval of consumed material
  const handleToggleApproval = (index: number) => {
    setConsumedMaterials((prev) =>
      prev.map((c, i) => (i === index ? { ...c, is_approved: !c.is_approved } : c))
    );
  };

  // Update consumed quantity
  const handleUpdateQuantity = (index: number, val: string) => {
    const qty = parseFloat(val) || 0;
    setConsumedMaterials((prev) =>
      prev.map((c, i) => (i === index ? { ...c, quantity: qty } : c))
    );
  };

  // Remove consumed item
  const handleRemoveConsumed = (index: number) => {
    setConsumedMaterials((prev) => prev.filter((_, i) => i !== index));
  };

  // Add material from inventory list to consumed items
  const handleAddFromInventory = (item: SiteInventoryItem) => {
    const existingIdx = consumedMaterials.findIndex((c) => c.material_id === item.material_id);
    if (existingIdx >= 0) {
      setConsumedMaterials((prev) =>
        prev.map((c, i) => (i === existingIdx ? { ...c, is_approved: true } : c))
      );
    } else {
      const newEntry: ConsumedMaterialItem = {
        material_id: item.material_id,
        name: item.name,
        unit: item.unit,
        available_quantity: item.quantity,
        quantity: item.quantity > 0 && item.quantity < 1 ? item.quantity : 1,
        is_approved: true,
        source: 'manual',
      };
      setConsumedMaterials((prev) => [newEntry, ...prev]);
    }
  };

  // Auto-add items detected from text with one click
  const handleApplyDetectedItems = () => {
    if (!liveDetected.matched.length) return;
    setConsumedMaterials((prev) => {
      const merged = [...prev];
      for (const item of liveDetected.matched) {
        const existingIdx = merged.findIndex((m) => m.material_id === item.material_id);
        if (existingIdx >= 0) {
          merged[existingIdx] = { ...merged[existingIdx], quantity: item.quantity, is_approved: true };
        } else {
          merged.unshift(item);
        }
      }
      return merged;
    });
  };

  // Handle Photo Upload (supports multiple files from camera or gallery)
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setPhotoError(null);
    setIsUploadingPhoto(true);
    try {
      const results = await Promise.allSettled(
        Array.from(files).map((file) => uploadFileSmart(file, { scope: 'dpr' }))
      );

      const uploadedUrls: string[] = [];
      const failures: string[] = [];

      results.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value?.secureUrl) {
          uploadedUrls.push(res.value.secureUrl);
        } else if (res.status === 'rejected') {
          failures.push(
            `${files[idx]?.name || 'Photo'}: ${res.reason?.message || 'Upload failed'}`
          );
        }
      });

      if (uploadedUrls.length > 0) {
        setPhotos((prev) => [...prev, ...uploadedUrls]);
      }
      if (failures.length > 0) {
        setPhotoError(failures[0]);
      }
    } catch (err: any) {
      setPhotoError(err?.message || 'Failed to upload site photo. Please try again.');
    } finally {
      setIsUploadingPhoto(false);
      if (e.target) e.target.value = '';
    }
  };

  // Milestone calculation logic:
  // Milestone with area is UNIVERSAL for progress.
  // Real progress bar calculates solely based on how much area is done vs total target area.
  // NO manual percentage can be entered!
  const selectedMilestone = effectiveMilestones.find((m) => m.id === formMilestoneId);
  const milestoneTotalArea = selectedMilestone?.total_area || 0;
  const milestoneCompletedArea = selectedMilestone?.completed_area || 0;
  const milestoneUnit = selectedMilestone?.area_unit || 'sq m';

  const todayAreaNum = formWorkCompletedArea !== '' ? Number(formWorkCompletedArea) : 0;
  const projectedTotalCompleted = milestoneCompletedArea + todayAreaNum;

  let calculatedProgressPercentage = selectedMilestone?.progress_percentage || 0;
  if (milestoneTotalArea > 0) {
    calculatedProgressPercentage = Math.min(100, Math.round((projectedTotalCompleted / milestoneTotalArea) * 100));
  } else if (todayAreaNum > 0) {
    calculatedProgressPercentage = Math.min(100, (selectedMilestone?.progress_percentage || 0) + todayAreaNum);
  }

  // Submit DPR
  const handleSubmit = async (targetStatus: 'SUBMITTED' | 'APPROVED' | 'DRAFT' = 'APPROVED') => {
    const effectiveSiteId =
      formSiteId && sites.some((s) => s.id === formSiteId) ? formSiteId : sites[0]?.id || '';
    if (!effectiveSiteId) {
      setFormError('Please select a site location.');
      return;
    }
    if (!workReport.trim()) {
      setFormError('Please enter the site work report and summary.');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    try {
      const approvedConsumptions: DprConsumptionPayload[] = consumedMaterials
        .filter((c) => c.is_approved && c.quantity > 0)
        .map((c) => ({
          material_id: c.material_id,
          quantity: c.quantity,
          unit: c.unit,
          name: c.name,
          source: c.source,
          notes: c.notes,
        }));

      let unlistedRemarks = '';
      if (unmatchedMaterials.length > 0) {
        unlistedRemarks = `Unlisted materials used on site: ${unmatchedMaterials
          .map((u) => `${u.material_name}${u.quantity ? ` (${u.quantity} ${u.unit || ''})` : ''}`)
          .join(', ')}`;
      }

      // Single report textarea serves as both summary and work_completed
      const payload: CreateDprData = {
        project_id: projectId,
        site_id: effectiveSiteId,
        date: formDate || new Date().toLocaleDateString('en-CA'),
        summary: workReport.trim(),
        work_completed: workReport.trim(),
        milestone_id: formMilestoneId || undefined,
        work_completed_area:
          formMilestoneId && formWorkCompletedArea !== ''
            ? Number(formWorkCompletedArea)
            : undefined,
        completion_percentage: formMilestoneId ? calculatedProgressPercentage : undefined,
        status: targetStatus,
        consumptions: approvedConsumptions.length > 0 ? approvedConsumptions : undefined,
        photos: photos.length > 0 ? photos : undefined,
        remarks: unlistedRemarks || undefined,
      };

      await dprApi.create(payload);
      apiClient.clearCache('/inventory');
      apiClient.clearCache('/purchase');
      apiClient.clearCache('/project-summary');
      apiClient.clearCache('/milestones');
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Submit DPR failed:', err);
      setFormError(err.message || 'Failed to submit Daily Progress Report');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateInlineMilestone = async () => {
    const currentSite = sites.find((s) => s.id === formSiteId);
    const effectiveProjId = projectId || currentSite?.project_id;
    if (!effectiveProjId) {
      setCreateMsError('Please select a project site first.');
      return;
    }
    if (newMsName.trim().length < 2) {
      setCreateMsError('Milestone name must be at least 2 characters.');
      return;
    }
    const targetIso =
      newMsTargetDate || new Date(Date.now() + 30 * 86_400_000).toLocaleDateString('en-CA');
    const parsedArea = newMsTotalArea.trim() ? Number(newMsTotalArea) : null;
    if (parsedArea !== null && (Number.isNaN(parsedArea) || parsedArea < 0)) {
      setCreateMsError('Target area must be 0 or greater.');
      return;
    }

    setCreatingMilestone(true);
    setCreateMsError(null);
    try {
      const res = await milestonesApi.create({
        project_id: effectiveProjId,
        name: newMsName.trim(),
        target_date: targetIso,
        planned_end_date: targetIso,
        total_area: parsedArea,
        area_unit: newMsUnit || 'sq ft',
        status: 'IN_PROGRESS',
      });
      const created = res.data;
      if (created?.id) {
        apiClient.clearCache('/milestones');
        setCreatedMilestones((prev) => [created, ...prev.filter((m) => m.id !== created.id)]);
        setFormMilestoneId(created.id);
        setFormWorkCompletedArea('');
        setShowCreateMilestone(false);
        setNewMsName('');
        setNewMsTotalArea('');
        window.dispatchEvent(new Event('apni:data-updated'));
      }
    } catch (err: any) {
      setCreateMsError(err?.message || 'Failed to create milestone');
    } finally {
      setCreatingMilestone(false);
    }
  };

  // Filter & sort site inventory (exclude items already in consumed list; in-stock first)
  const normalizedInventoryQuery = inventorySearch.trim().toLowerCase();
  const consumedMaterialIds = new Set(consumedMaterials.map((c) => c.material_id));
  const availableInventoryItems = siteInventory
    .filter((item) => {
      if (consumedMaterialIds.has(item.material_id)) return false;
      if (!normalizedInventoryQuery) return true;
      return (
        item.name.toLowerCase().includes(normalizedInventoryQuery) ||
        Boolean(item.category && item.category.toLowerCase().includes(normalizedInventoryQuery)) ||
        item.unit.toLowerCase().includes(normalizedInventoryQuery)
      );
    })
    .sort((a, b) => {
      const aInStock = a.quantity > 0 ? 1 : 0;
      const bInStock = b.quantity > 0 ? 1 : 0;
      if (aInStock !== bInStock) return bInStock - aInStock;
      return a.name.localeCompare(b.name);
    });

  const approvedCount = consumedMaterials.filter((c) => c.is_approved && c.quantity > 0).length;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
      <div className="w-full max-w-5xl h-[100dvh] sm:h-[92vh] sm:max-h-[760px] bg-white sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-gray-100">
        
        {/* ─── MODAL HEADER ─── */}
        <div className="min-h-14 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5 sm:py-3 px-3.5 sm:px-5 border-b border-gray-100 flex justify-between items-center gap-2 bg-gray-50/80 shrink-0 z-20">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="size-8 bg-[#2648E7]/10 text-[#2648E7] rounded-xl flex items-center justify-center shrink-0 shadow-xs">
              <Building size={18} />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-gray-900 leading-tight truncate">
                Daily Progress Report (DPR)
              </h2>
              <p className="hidden sm:block text-[11px] text-gray-500 truncate">
                Record site work, optional milestone progress, and consumed materials
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close DPR modal"
            className="size-8 rounded-full hover:bg-gray-200/80 flex items-center justify-center text-gray-500 hover:text-gray-800 transition-colors cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* ─── SCROLLABLE FORM BODY (2-COL WORKSPACE) ─── */}
        <div className="flex-1 overflow-y-auto lg:overflow-hidden flex flex-col min-h-0 custom-scrollbar">
          
          {/* Site Anchor & Date Row */}
          <div className="px-4 sm:px-5 py-2.5 border-b border-gray-100 bg-white grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 shrink-0">
            <div>
              <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                Select Site Location *
              </label>
              <div className="relative">
                <select
                  value={formSiteId}
                  onChange={(e) => setFormSiteId(e.target.value)}
                  className="w-full px-3 py-1.5 bg-gray-50/80 border border-gray-200 rounded-xl text-xs font-semibold text-gray-800 outline-none focus:border-[#2648E7] focus:bg-white transition-all appearance-none cursor-pointer"
                >
                  {sites.length === 0 ? (
                    <option value="">No sites available</option>
                  ) : (
                    sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))
                  )}
                </select>
                <ChevronDown size={14} className="absolute right-3 top-2.5 text-gray-400 pointer-events-none" />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-gray-700 uppercase tracking-wider mb-1">
                Report Date *
              </label>
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full px-3 py-1.5 bg-gray-50/80 border border-gray-200 rounded-xl text-xs font-semibold text-gray-800 outline-none focus:border-[#2648E7] focus:bg-white transition-all cursor-pointer"
              />
            </div>
          </div>

          {/* Error Notice */}
          {formError && (
            <div className="mx-4 sm:mx-5 mt-2.5 px-3 py-2 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl flex items-center justify-between animate-in fade-in shrink-0">
              <div className="flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0 text-red-500" />
                <span>{formError}</span>
              </div>
              <button onClick={() => setFormError(null)} className="text-red-400 hover:text-red-700 cursor-pointer"><X size={14} /></button>
            </div>
          )}

          {/* ─── MAIN 2-COLUMN WORKSPACE ─── */}
          <div className="flex-1 flex flex-col lg:grid lg:grid-cols-12 gap-4 p-3.5 sm:p-5 lg:overflow-hidden lg:min-h-0">
            
            {/* ════════ LEFT COLUMN: UNIFIED WORK REPORT & AREA-BASED MILESTONE ════════ */}
            <div className="lg:col-span-6 flex flex-col gap-3 lg:h-full lg:overflow-y-auto lg:custom-scrollbar lg:pr-1 lg:min-h-0">
              
              {/* Card 1: SINGLE UNIFIED TEXTAREA FOR SITE WORK REPORT & SUMMARY */}
              <div className="bg-white border border-gray-200 rounded-2xl p-3.5 flex flex-col gap-2.5 shrink-0 shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-black uppercase tracking-wider text-gray-800">
                      Site Work Report & Summary *
                    </span>
                  </div>

                  {/* Speech Dictation Mode Toggle */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div className="inline-flex rounded-lg p-0.5 bg-gray-100 border border-gray-200 text-xs">
                      <button
                        type="button"
                        onClick={() => setInputMode('voice')}
                        className={`px-2 py-0.5 rounded-md font-semibold text-[11px] whitespace-nowrap transition-colors flex items-center gap-1 cursor-pointer ${
                          inputMode === 'voice'
                            ? 'bg-[#2648E7] text-white shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        <Mic size={11} /> Voice Mic
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputMode('text')}
                        className={`px-2 py-0.5 rounded-md font-semibold text-[11px] whitespace-nowrap transition-colors flex items-center gap-1 cursor-pointer ${
                          inputMode === 'text'
                            ? 'bg-[#2648E7] text-white shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        ✍ Keyboard
                      </button>
                    </div>

                    {inputMode === 'voice' && speechSupported && (
                      <select
                        value={speechLang}
                        onChange={(e) => setSpeechLang(e.target.value as any)}
                        className="text-[10px] font-semibold px-2 py-1 bg-white border border-gray-200 rounded-lg text-gray-700 outline-none cursor-pointer"
                      >
                        <option value="en-IN">English (India)</option>
                        <option value="hi-IN">Hindi (हिन्दी)</option>
                      </select>
                    )}
                  </div>
                </div>

                {/* Single Clean Textarea */}
                <div className="relative">
                  <textarea
                    rows={4}
                    required
                    value={workReport}
                    onChange={(e) => setWorkReport(e.target.value)}
                    placeholder="Describe what work was taken and completed today (e.g. Ground floor slab casting completed with 80 cement bags and 12 workers, plastering in progress)..."
                    className="w-full px-3.5 py-2.5 pr-12 bg-gray-50/50 border border-gray-200 rounded-xl text-xs text-gray-800 placeholder:text-gray-400 focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] focus:bg-white outline-none resize-none transition-all shadow-inner"
                  />

                  {inputMode === 'voice' && speechSupported && (
                    <button
                      type="button"
                      onClick={toggleSpeechRecognition}
                      className={`absolute right-2.5 bottom-2.5 p-2 rounded-full transition-all cursor-pointer ${
                        isListening
                          ? 'bg-red-500 text-white animate-pulse ring-4 ring-red-100 shadow-md'
                          : 'bg-[#2648E7] text-white hover:bg-[#1a35b3] shadow-xs'
                      }`}
                      title={isListening ? 'Stop listening' : 'Start speaking'}
                    >
                      {isListening ? <MicOff size={15} /> : <Mic size={15} />}
                    </button>
                  )}
                </div>

                {/* Voice Listening Bar */}
                {isListening && (
                  <div className="flex items-center justify-between p-2 rounded-xl bg-red-50 border border-red-200 animate-in fade-in duration-150 shadow-2xs">
                    <div className="flex items-center gap-2">
                      <span className="relative flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500"></span>
                      </span>
                      <span className="text-xs font-bold text-red-800">
                        Listening in {speechLang === 'en-IN' ? 'English (India)' : 'Hindi'}... Speak clearly
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={toggleSpeechRecognition}
                      className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white rounded-lg text-[11px] font-bold shadow-xs cursor-pointer flex items-center gap-1 transition-colors"
                    >
                      <Check size={12} strokeWidth={3} /> Done Speaking
                    </button>
                  </div>
                )}

                {speechError && (
                  <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center justify-between gap-2 shadow-2xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                      <span className="truncate">{speechError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSpeechError(null)}
                      className="text-amber-600 hover:text-amber-900 text-[10px] font-bold shrink-0 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}

                {/* Instant Local Detection Preview */}
                {liveDetected && liveDetected.matched.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 items-center p-2 bg-indigo-50/60 border border-indigo-100 rounded-xl">
                    <span className="text-[10px] font-bold text-indigo-900 uppercase tracking-wider">
                      Items detected in text:
                    </span>
                    {liveDetected.matched.map((m) => (
                      <span
                        key={m.material_id}
                        className="text-[10px] font-bold bg-white text-emerald-800 border border-emerald-300 px-1.5 py-0.5 rounded-lg flex items-center gap-1 shadow-2xs"
                      >
                        <Check size={11} className="text-emerald-600" strokeWidth={3} /> {m.quantity} {m.name}
                      </span>
                    ))}
                    <button
                      type="button"
                      onClick={handleApplyDetectedItems}
                      className="text-[10px] font-bold text-[#2648E7] hover:underline cursor-pointer ml-auto"
                    >
                      Apply all to inventory
                    </button>
                  </div>
                )}

                <p className="text-[10px] text-gray-400">
                  One report is enough: serves as the executive summary and detailed work log.
                </p>
              </div>

              {/* Card 2: OPTIONAL MILESTONE PROGRESS + INLINE CREATE MILESTONE */}
              <div className="bg-white border border-gray-200 rounded-2xl p-3.5 flex flex-col gap-3 shrink-0 shadow-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-black uppercase tracking-wider text-gray-800 flex items-center gap-1.5">
                    <Calendar size={13} className="text-[#2648E7]" />
                    Milestone Progress (Optional)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateMilestone((prev) => !prev);
                      setCreateMsError(null);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2648E7]/10 hover:bg-[#2648E7]/20 text-[#2648E7] text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    <Plus size={12} /> {showCreateMilestone ? 'Close' : 'New Milestone'}
                  </button>
                </div>

                {/* Inline New Milestone Creator */}
                {showCreateMilestone && (
                  <div className="p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-2.5 animate-in fade-in duration-150">
                    <p className="text-[11px] font-bold text-gray-900">Create Milestone for This Project</p>
                    {createMsError && (
                      <p className="text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                        {createMsError}
                      </p>
                    )}
                    <input
                      type="text"
                      value={newMsName}
                      onChange={(e) => setNewMsName(e.target.value)}
                      placeholder="Milestone title (e.g. First Floor Slab)"
                      className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold text-gray-900 outline-none focus:border-[#2648E7]"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-gray-600 mb-0.5">Target Date</label>
                        <input
                          type="date"
                          value={newMsTargetDate}
                          onChange={(e) => setNewMsTargetDate(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs text-gray-800 outline-none focus:border-[#2648E7]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-600 mb-0.5">Target Area</label>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={newMsTotalArea}
                          onChange={(e) => setNewMsTotalArea(e.target.value)}
                          placeholder="e.g. 1200"
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs text-gray-800 outline-none focus:border-[#2648E7]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-gray-600 mb-0.5">Unit</label>
                        <select
                          value={newMsUnit}
                          onChange={(e) => setNewMsUnit(e.target.value)}
                          className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs text-gray-800 outline-none focus:border-[#2648E7]"
                        >
                          <option value="sq ft">sq ft</option>
                          <option value="sq m">sq m</option>
                          <option value="rft">rft</option>
                          <option value="units">units</option>
                          <option value="floors">floors</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setShowCreateMilestone(false);
                          setCreateMsError(null);
                        }}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-gray-600 hover:bg-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={creatingMilestone}
                        onClick={handleCreateInlineMilestone}
                        className="px-3 py-1.5 rounded-lg bg-[#2648E7] hover:bg-[#1a35b3] text-white text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                      >
                        {creatingMilestone ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                        {creatingMilestone ? 'Creating...' : 'Create & Link'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Milestone Select */}
                <div>
                  <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                    Link Milestone (Optional)
                  </label>
                  <div className="relative">
                    <select
                      value={formMilestoneId}
                      onChange={(e) => {
                        setFormMilestoneId(e.target.value);
                        setFormWorkCompletedArea('');
                      }}
                      className="w-full px-3 py-2 bg-gray-50/80 border border-gray-200 rounded-xl text-xs font-semibold text-gray-800 outline-none focus:border-[#2648E7] focus:bg-white cursor-pointer appearance-none pr-8 truncate"
                    >
                      <option value="">-- No Milestone Linked --</option>
                      {effectiveMilestones.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} {m.total_area && m.total_area > 0 ? `(${m.completed_area || 0} / ${m.total_area} ${m.area_unit || 'sq m'})` : `(${m.progress_percentage || 0}%)`}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={14} className="absolute right-3 top-2.5 text-gray-400 pointer-events-none" />
                  </div>
                </div>

                {/* Selected Milestone Area Tracker */}
                {selectedMilestone ? (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <h4 className="text-xs font-bold text-gray-900">{selectedMilestone.name}</h4>
                        <p className="text-[11px] text-gray-500 mt-0.5">
                          Total Scope Target: <strong className="text-gray-800 font-bold">{milestoneTotalArea > 0 ? `${milestoneTotalArea} ${milestoneUnit}` : 'Not set'}</strong>
                          {milestoneTotalArea > 0 && (
                            <> · Completed so far: <strong className="text-gray-800 font-bold">{milestoneCompletedArea} {milestoneUnit}</strong></>
                          )}
                        </p>
                      </div>
                      <span className="text-xs font-black text-[#2648E7] bg-white px-2 py-0.5 rounded-lg border border-indigo-100 shadow-2xs">
                        {selectedMilestone.progress_percentage || 0}% Current
                      </span>
                    </div>

                    {/* Area Done in this DPR Input */}
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        How much area was done in this report? *
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={formWorkCompletedArea}
                          onChange={(e) => setFormWorkCompletedArea(e.target.value ? Number(e.target.value) : '')}
                          placeholder={milestoneTotalArea > 0 ? `e.g. ${Math.min(200, Math.max(10, milestoneTotalArea - milestoneCompletedArea))}` : 'e.g. 200'}
                          className="w-36 px-3 py-1.5 bg-white border border-gray-300 rounded-xl text-xs font-bold text-gray-900 outline-none focus:border-[#2648E7] focus:ring-2 focus:ring-[#2648E7]/20"
                        />
                        <span className="text-xs font-extrabold text-gray-700 bg-gray-200/80 px-2.5 py-1.5 rounded-xl border border-gray-300">
                          {milestoneUnit}
                        </span>
                      </div>
                      <p className="text-[10px] text-gray-500 mt-1">
                        No manual percentage needed — actual progress percentage is calculated automatically.
                      </p>
                    </div>

                    {/* Universal Calculated Progress Bar */}
                    <div className="space-y-1.5 pt-1 border-t border-gray-200">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-gray-700">
                          Resulting Milestone Progress:
                        </span>
                        <span className="font-black text-[#2648E7] text-xs">
                          {milestoneTotalArea > 0 ? (
                            <span>{projectedTotalCompleted} / {milestoneTotalArea} {milestoneUnit} ({calculatedProgressPercentage}%)</span>
                          ) : (
                            <span>{calculatedProgressPercentage}%</span>
                          )}
                        </span>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2.5 overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            calculatedProgressPercentage >= 100 ? 'bg-emerald-500' : 'bg-[#2648E7]'
                          }`}
                          style={{ width: `${Math.min(100, calculatedProgressPercentage)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-gray-400 italic">
                    Optional — link a milestone to track area progress, or submit DPR without one.
                  </p>
                )}

                {/* Photo Evidence Section */}
                <div className="pt-3 border-t border-gray-100 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase tracking-wider text-gray-800 flex items-center gap-1.5">
                      <Camera size={13} className="text-[#2648E7]" />
                      Site Evidence Photos
                    </span>
                    {photos.length > 0 && (
                      <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                        {photos.length} Photo{photos.length > 1 ? 's' : ''} Attached
                      </span>
                    )}
                  </div>

                  {/* Hidden inputs for Camera (click photo) and Gallery */}
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    ref={cameraInputRef}
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    ref={galleryInputRef}
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />

                  {/* Action Buttons: Click Photo & Choose from Gallery */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => cameraInputRef.current?.click()}
                      disabled={isUploadingPhoto}
                      className="flex items-center justify-center gap-2 py-2 px-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                    >
                      {isUploadingPhoto ? (
                        <Loader2 size={14} className="animate-spin text-white" />
                      ) : (
                        <Camera size={14} />
                      )}
                      <span>Click Photo</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => galleryInputRef.current?.click()}
                      disabled={isUploadingPhoto}
                      className="flex items-center justify-center gap-2 py-2 px-3 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 rounded-xl text-xs font-bold shadow-xs transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                    >
                      <ImageIcon size={14} className="text-gray-500" />
                      <span>Choose from Gallery</span>
                    </button>
                  </div>

                  {photoError && (
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-[11px] font-medium">
                      <span className="flex items-center gap-1.5">
                        <AlertCircle size={13} className="shrink-0" />
                        {photoError}
                      </span>
                      <button
                        type="button"
                        onClick={() => setPhotoError(null)}
                        className="text-red-700 hover:text-red-900 cursor-pointer"
                        aria-label="Dismiss photo error"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  )}

                  {/* Uploaded Photos Preview Grid */}
                  {photos.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {photos.map((url, idx) => (
                        <div key={idx} className="relative size-14 rounded-xl overflow-hidden border border-gray-200 group shadow-xs">
                          <img src={url} alt={`evidence-${idx}`} className="w-full h-full object-cover" />
                          <button
                            type="button"
                            onClick={() => setPhotos((prev) => prev.filter((_, i) => i !== idx))}
                            className="absolute top-0.5 right-0.5 bg-black/60 hover:bg-red-600 text-white p-0.5 rounded-full transition-colors cursor-pointer"
                            title="Remove photo"
                          >
                            <X size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ════════ RIGHT COLUMN: SITE INVENTORY & CONSUMED MATERIALS ════════ */}
            <div className="lg:col-span-6 flex flex-col lg:h-full bg-slate-50/80 rounded-2xl border border-slate-200/80 p-3 sm:p-3.5 lg:overflow-hidden lg:min-h-0">
              
              {/* Header & Search */}
              <div className="mb-2.5 shrink-0">
                <div className="flex items-center justify-between mb-1.5">
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-gray-900 flex items-center gap-1.5">
                      <Layers size={14} className="text-[#2648E7]" />
                      Site Inventory & Consumed Materials
                    </h3>
                    <p className="text-[10px] text-gray-500">
                      Select materials used on site today to deduct stock automatically
                    </p>
                  </div>

                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">
                    {approvedCount} selected
                  </span>
                </div>

                {/* Search Bar */}
                <div className="relative">
                  <Search size={13} className="absolute left-2.5 top-2.5 text-gray-400" />
                  <input
                    type="text"
                    value={inventorySearch}
                    onChange={(e) => setInventorySearch(e.target.value)}
                    placeholder="Search site inventory (e.g. Cement, Sand, Steel)..."
                    className="w-full pl-8 pr-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs placeholder:text-gray-400 focus:ring-2 focus:ring-[#2648E7]/20 focus:border-[#2648E7] outline-none"
                  />
                  {inventorySearch && (
                    <button
                      onClick={() => setInventorySearch('')}
                      className="absolute right-2.5 top-2 text-gray-400 hover:text-gray-600 cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              {/* Consumed Materials List */}
              <div className="space-y-2.5 lg:flex-1 lg:overflow-y-auto lg:custom-scrollbar lg:min-h-0 lg:pr-1">
                
                {/* Consumed / Approved Items */}
                {consumedMaterials.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-900">
                        Consumed Items to Deduct
                      </span>
                      <span className="text-[10px] text-gray-400">Click checkmark to toggle</span>
                    </div>

                    {consumedMaterials.map((item, idx) => {
                      const isExceeding = item.quantity > item.available_quantity;
                      return (
                        <div
                          key={item.material_id}
                          className={`p-2.5 rounded-xl border transition-all ${
                            item.is_approved
                              ? 'bg-white border-indigo-200 shadow-xs'
                              : 'bg-gray-100/70 border-gray-200 opacity-60'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2 flex-1">
                              <button
                                type="button"
                                onClick={() => handleToggleApproval(idx)}
                                className={`size-5 mt-0.5 rounded-lg border flex items-center justify-center transition-colors cursor-pointer ${
                                  item.is_approved
                                    ? 'bg-[#2648E7] border-[#2648E7] text-white'
                                    : 'bg-white border-gray-300 text-transparent'
                                }`}
                              >
                                <Check size={13} strokeWidth={3} />
                              </button>

                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-bold text-gray-900 truncate">
                                    {item.name}
                                  </span>
                                  {isExceeding && (
                                    <span className="text-[10px] font-bold text-red-700 bg-red-50 border border-red-200 px-1 rounded flex items-center gap-0.5">
                                      <AlertTriangle size={10} /> Exceeds stock
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-gray-500">
                                  In Store: <span className="font-semibold text-gray-700">{item.available_quantity} {item.unit}</span>
                                </p>
                              </div>
                            </div>

                            {/* Quantity Input */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.quantity || ''}
                                onChange={(e) => handleUpdateQuantity(idx, e.target.value)}
                                className="w-16 px-1.5 py-1 text-center bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold outline-none focus:border-[#2648E7]"
                              />
                              <span className="text-[10px] font-bold text-gray-600 w-10 truncate">
                                {item.unit}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleRemoveConsumed(idx)}
                                className="text-gray-300 hover:text-red-500 p-1 cursor-pointer"
                                title="Remove"
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Available Inventory to Add */}
                <div className="pt-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-gray-500 mb-1.5 block">
                    Available in Site Inventory ({availableInventoryItems.length})
                  </span>

                  {loadingInventory ? (
                    <div className="py-6 flex items-center justify-center gap-2 text-xs text-gray-400">
                      <Loader2 size={14} className="animate-spin text-[#2648E7]" /> Loading site materials...
                    </div>
                  ) : inventoryError ? (
                    <div className="py-4 px-3 text-center text-xs text-red-600 bg-red-50 rounded-xl border border-red-200">
                      {inventoryError}
                    </div>
                  ) : availableInventoryItems.length === 0 ? (
                    <div className="py-4 text-center text-xs text-gray-400 bg-white rounded-xl border border-dashed border-gray-200">
                      {siteInventory.length === 0
                        ? 'No inventory items found for this site.'
                        : inventorySearch.trim()
                        ? 'No matching materials found.'
                        : 'All site inventory items selected.'}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      {availableInventoryItems.map((item) => (
                        <div
                          key={item.id}
                          className="p-2 bg-white rounded-xl border border-gray-100 flex items-center justify-between gap-2 hover:border-gray-200 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-gray-800 leading-tight truncate">{item.name}</p>
                            <p className="text-[10px] text-gray-500 flex items-center gap-1.5 flex-wrap">
                              <span>
                                In Stock:{' '}
                                <span className={`font-semibold ${item.quantity > 0 ? 'text-emerald-700' : 'text-amber-700'}`}>
                                  {item.quantity} {item.unit}
                                </span>
                              </span>
                              {item.category && <span className="text-gray-400">· {item.category}</span>}
                              {item.siteName && <span className="text-gray-400">· {item.siteName}</span>}
                            </p>
                          </div>

                          <button
                            type="button"
                            onClick={() => handleAddFromInventory(item)}
                            className="px-2.5 py-1 bg-gray-50 hover:bg-indigo-50 border border-gray-200 hover:border-indigo-300 text-gray-700 hover:text-[#2648E7] text-[10px] font-bold rounded-lg flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                          >
                            <Plus size={11} /> Add
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </div>
            </div>
          </div>
        </div>

        {/* ─── MODAL FOOTER ─── */}
        <div className="min-h-16 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] px-3 sm:px-5 border-t border-gray-100 bg-gray-50/90 backdrop-blur-sm flex items-center justify-between gap-2 shrink-0 z-20">
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500 hidden sm:inline">
              Work Report + Area Progress + Inventory deduction saved in 1 step.
            </span>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-200 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit('DRAFT')}
              className="px-2.5 sm:px-3.5 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-300 hover:bg-gray-100 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
            >
              Save Draft
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => handleSubmit('APPROVED')}
              className="px-3.5 sm:px-5 py-2 text-xs font-bold text-white bg-[#2648E7] hover:bg-[#1a35b3] disabled:opacity-50 rounded-xl shadow-md transition-all flex items-center gap-1.5 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> Submitting...
                </>
              ) : (
                <>
                  <CheckCircle2 size={14} /> Submit DPR
                </>
              )}
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
