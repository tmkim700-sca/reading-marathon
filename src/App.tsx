import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Play, Pause, RotateCcw, Target, Settings, BookOpen, CheckCircle2, Flag, Upload, FileText, Loader2, FolderPlus, Trash2, Library, X } from 'lucide-react';
import { motion } from 'motion/react';
import { getAllFiles, saveFile, deleteFile } from './db';

export default function App() {
  const [cpm, setCpm] = useState<number>(400); // Characters per minute
  const [goal, setGoal] = useState<number>(10); // Daily goal in pages
  const [fontSize, setFontSize] = useState<number>(12); // Font size in pixels
  const [pagesRead, setPagesRead] = useState<number>(0);
  const [text, setText] = useState<string>("속독(Speed Reading)이란 글을 빠르고 정확하게 읽어내는 독서 기술을 의미합니다. 단순히 눈동자를 빨리 움직이는 것을 넘어, 뇌의 정보 처리 속도를 높이고 문맥을 파악하는 능력을 향상시키는 것이 핵심입니다.\n\n이 앱을 통해 당신의 독서 속도를 측정하고, 매일 꾸준한 연습으로 목표를 달성해 보세요. 꾸준한 훈련은 집중력 향상과 더불어 더 많은 잠재력을 일깨워 줄 것입니다.");

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [elapsedTime, setElapsedTime] = useState<number>(0);
  const [isFinished, setIsFinished] = useState<boolean>(false);
  const [hasMarked, setHasMarked] = useState<boolean>(false);
  const [isLoadingFile, setIsLoadingFile] = useState<boolean>(false);
  const [fileName, setFileName] = useState<string>("기본 텍스트");
  const [bookTitle, setBookTitle] = useState<string>("속독 연습");
  const [bookAuthor, setBookAuthor] = useState<string>("작자 미상");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [library, setLibrary] = useState<File[]>([]);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [bookMetadata, setBookMetadata] = useState<Record<string, { title: string; author: string }>>({});

  const [docInfo, setDocInfo] = useState<{
    name: string;
    size: number;
    type: 'text' | 'docx' | 'pdf';
    totalPages: number;
    rawTextChunks?: string[];
    pdfDoc?: any;
  } | null>(null);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const PAGE_CHAR_LIMIT = 1000;

  const chunkText = (raw: string, limit: number) => {
    const chunks = [];
    for (let i = 0; i < raw.length; i += limit) {
      chunks.push(raw.slice(i, i + limit));
    }
    return chunks.length > 0 ? chunks : [""];
  };

  const loadPdfPage = async (pdfDoc: any, pageNum: number) => {
    try {
      setIsLoadingFile(true);
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map((item: any) => item.str).join(' ');
      setText(pageText.trim() === '' ? '텍스트를 추출할 수 없습니다.' : pageText);
      reset();
    } catch(err) {
      console.error(err);
      alert('PDF 페이지를 읽는 중 오류가 발생했습니다.');
    } finally {
      setIsLoadingFile(false);
    }
  };

  const saveProgress = (name: string, size: number, page: number) => {
    localStorage.setItem(`speed_reader_${name}_${size}`, JSON.stringify({ currentPage: page }));
  };

  const handleTitleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTitle = e.target.value;
    setBookTitle(newTitle);
    if (activeFileId) {
      const updated = { title: newTitle, author: bookAuthor };
      localStorage.setItem(`speed_reader_meta_${activeFileId}`, JSON.stringify(updated));
      setBookMetadata(prev => ({ ...prev, [activeFileId]: updated }));
    }
  };

  const handleAuthorChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newAuthor = e.target.value;
    setBookAuthor(newAuthor);
    if (activeFileId) {
      const updated = { title: bookTitle, author: newAuthor };
      localStorage.setItem(`speed_reader_meta_${activeFileId}`, JSON.stringify(updated));
      setBookMetadata(prev => ({ ...prev, [activeFileId]: updated }));
    }
  };

  const processFile = async (file: File) => {
    try {
      setIsLoadingFile(true);
      setFileName(file.name);
      const fileId = `${file.name}_${file.size}`;
      
      let title = file.name.replace(/\.[^/.]+$/, "");
      let author = "작자 미상";
      
      const savedMeta = localStorage.getItem(`speed_reader_meta_${fileId}`);
      if (savedMeta) {
        try {
          const meta = JSON.parse(savedMeta);
          if (meta.title) title = meta.title;
          if (meta.author) author = meta.author;
        } catch (e) {
          console.error("Failed to parse metadata", e);
        }
      }
      
      setBookTitle(title);
      setBookAuthor(author);
      setBookMetadata(prev => ({ ...prev, [fileId]: { title, author } }));

      let initialPage = 1;
      const savedProgress = localStorage.getItem(`speed_reader_${file.name}_${file.size}`);
      if (savedProgress) {
        try {
          const parsed = JSON.parse(savedProgress);
          initialPage = parsed.currentPage || 1;
        } catch (e) {
          console.error("Failed to parse progress", e);
        }
      }

      if (file.type === 'application/pdf' || file.name.endsWith('.pdf')) {
        const arrayBuffer = await file.arrayBuffer();
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version || '5.7.284'}/build/pdf.worker.min.mjs`;

        const pdf = await pdfjsLib.getDocument({ 
          data: arrayBuffer,
          cMapUrl: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version || '5.7.284'}/cmaps/`,
          cMapPacked: true,
          standardFontDataUrl: `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version || '5.7.284'}/standard_fonts/`,
        }).promise;
        
        setDocInfo({
          name: file.name,
          size: file.size,
          type: 'pdf',
          totalPages: pdf.numPages,
          pdfDoc: pdf
        });
        setCurrentPage(initialPage);
        await loadPdfPage(pdf, initialPage);
      } else {
        let extractedText = '';
        if (file.type === 'text/plain' || file.name.endsWith('.txt') || file.type === '') {
          const buffer = await file.arrayBuffer();
          try {
            const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
            extractedText = utf8Decoder.decode(buffer);
          } catch (e) {
            const euckrDecoder = new TextDecoder('euc-kr');
            extractedText = euckrDecoder.decode(buffer);
          }
        } else if (
          file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || 
          file.name.endsWith('.docx')
        ) {
          const arrayBuffer = await file.arrayBuffer();
          const mammoth = await import('mammoth');
          const result = await mammoth.extractRawText({ arrayBuffer });
          extractedText = result.value;
        } else {
          alert('지원하지 않는 파일 형식입니다. TXT, PDF, DOCX 파일만 업로드 가능합니다.');
          setIsLoadingFile(false);
          return;
        }

        const chunks = chunkText(extractedText, PAGE_CHAR_LIMIT);
        setDocInfo({
          name: file.name,
          size: file.size,
          type: file.name.endsWith('.docx') ? 'docx' : 'text',
          totalPages: chunks.length,
          rawTextChunks: chunks
        });
        
        setCurrentPage(initialPage);
        const pageText = chunks[initialPage - 1] || "";
        setText(pageText.trim() === '' ? '텍스트를 추출할 수 없습니다.' : pageText);
        reset();
      }
    } catch (err) {
      console.error(err);
      alert('파일을 읽는 중 오류가 발생했습니다.');
    } finally {
      setIsLoadingFile(false);
    }
  };

  const handlePageChange = async (newPage: number) => {
    if (!docInfo) return;
    const boundedPage = Math.max(1, Math.min(newPage, docInfo.totalPages));
    if (boundedPage === currentPage) return;
    
    setCurrentPage(boundedPage);
    saveProgress(docInfo.name, docInfo.size, boundedPage);

    if (containerRef.current) {
      containerRef.current.scrollTo(0, 0);
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });

    if (docInfo.type === 'pdf' && docInfo.pdfDoc) {
      await loadPdfPage(docInfo.pdfDoc, boundedPage);
    } else if (docInfo.rawTextChunks) {
      const pageText = docInfo.rawTextChunks[boundedPage - 1] || "";
      setText(pageText.trim() === '' ? '텍스트를 추출할 수 없습니다.' : pageText);
      reset();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      addFilesToLibrary(Array.from(files));
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      addFilesToLibrary(Array.from(files));
    }
  };

  const [isLibraryModalOpen, setIsLibraryModalOpen] = useState(false);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getAllFiles().then(files => {
      if (files && files.length > 0) {
        setLibrary(files);
        const metaDict: Record<string, { title: string; author: string }> = {};
        files.forEach(file => {
          const fileId = `${file.name}_${file.size}`;
          const savedMeta = localStorage.getItem(`speed_reader_meta_${fileId}`);
          if (savedMeta) {
            try {
              metaDict[fileId] = JSON.parse(savedMeta);
            } catch (e) {
              console.error(e);
            }
          }
        });
        setBookMetadata(metaDict);

        // Load previously active book/document from library or default to first
        const savedLastActive = localStorage.getItem('speed_reader_last_active_file');
        let fileToLoad = files[0];
        if (savedLastActive) {
          const matched = files.find(file => `${file.name}_${file.size}` === savedLastActive);
          if (matched) {
            fileToLoad = matched;
          }
        }
        if (fileToLoad) {
          selectBook(fileToLoad);
        }
      }
    }).catch(console.error);
  }, []);

  const addFilesToLibrary = async (newFiles: File[]) => {
    const validFiles = newFiles.filter(f => 
      f.name.endsWith('.txt') || 
      f.name.endsWith('.pdf') || 
      f.name.endsWith('.docx') || 
      f.type.includes('pdf') || 
      f.type.includes('text') || 
      f.type.includes('wordprocessingml') ||
      f.type === ''
    );

    if (validFiles.length === 0) return;

    validFiles.forEach(nf => {
      saveFile(`${nf.name}_${nf.size}`, nf).catch(console.error);
    });

    setLibrary(prev => {
      const combined = [...prev];
      validFiles.forEach(nf => {
        if (!combined.some(ef => ef.name === nf.name && ef.size === nf.size)) {
          combined.push(nf);
        }
      });
      return combined;
    });

    if (validFiles.length > 0) {
      selectBook(validFiles[0]);
    }
  };

  const removeFileFromLibrary = async (e: React.MouseEvent, file: File) => {
    e.stopPropagation();
    const id = `${file.name}_${file.size}`;
    setLibrary(prev => prev.filter(f => `${f.name}_${f.size}` !== id));
    deleteFile(id).catch(console.error);
    if (activeFileId === id) {
      setActiveFileId(null);
      localStorage.removeItem('speed_reader_last_active_file');
      setText("속독(Speed Reading)이란 글을 빠르고 정확하게 읽어내는 독서 기술을 의미합니다. 단순히 눈동자를 빨리 움직이는 것을 넘어, 뇌의 정보 처리 속도를 높이고 문맥을 파악하는 능력을 향상시키는 것이 핵심입니다.\n\n이 앱을 통해 당신의 독서 속도를 측정하고, 매일 꾸준한 연습으로 목표를 달성해 보세요. 꾸준한 훈련은 집중력 향상과 더불어 더 많은 잠재력을 일깨워 줄 것입니다.");
      setFileName("기본 텍스트");
      setBookTitle("속독 연습");
      setBookAuthor("작자 미상");
      setDocInfo(null);
      reset();
    }
  };

  const selectBook = (file: File) => {
    const fileId = `${file.name}_${file.size}`;
    setActiveFileId(fileId);
    localStorage.setItem('speed_reader_last_active_file', fileId);
    processFile(file);
  };

  const requestRef = useRef<number>(undefined);
  const startTimeRef = useRef<number | null>(null);
  const pauseTimeRef = useRef<number>(0);

  const containerRef = useRef<HTMLDivElement>(null);

  interface Token {
    text: string;
    start: number;
    end: number;
    isWord: boolean;
  }

  // Tokenize the input text into words and spaces to preserve formatting exactly
  const tokens = useMemo(() => {
    const result: Token[] = [];
    let currentStart = 0;
    const parts = text.match(/([^ \n\t]+|[ \n\t]+)/g) || [];
    for (const part of parts) {
      result.push({
        text: part,
        start: currentStart,
        end: currentStart + part.length,
        isWord: /\S/.test(part)
      });
      currentStart += part.length;
    }
    return result;
  }, [text]);

  const totalChars = useMemo(() => text.length, [text]);
  const currentChars = (cpm / 60000) * elapsedTime;

  const activeTokenIndex = useMemo(() => {
    return tokens.findIndex(t => currentChars >= t.start && currentChars < t.end);
  }, [currentChars, tokens]);

  // Reference object for safe values in requestAnimationFrame animate closure
  const stateRef = useRef({
    tokens,
    totalChars,
    cpm,
    isPlaying,
    isFinished
  });

  useEffect(() => {
    stateRef.current = {
      tokens,
      totalChars,
      cpm,
      isPlaying,
      isFinished
    };
  }, [tokens, totalChars, cpm, isPlaying, isFinished]);

  const lastUpdateElapsedRef = useRef<number>(0);
  const lastActiveIdxRef = useRef<number>(-1);

  const animate = (time: number) => {
    const { tokens: curTokens, totalChars: curTotalChars, cpm: curCpm, isPlaying: curIsPlaying } = stateRef.current;
    
    if (!curIsPlaying) return;

    if (startTimeRef.current === null) {
      startTimeRef.current = time - pauseTimeRef.current;
    }
    const elapsed = time - startTimeRef.current;
    
    const expectedChars = (curCpm / 60000) * elapsed;
    if (expectedChars >= curTotalChars) {
      setElapsedTime(curTotalChars / (curCpm / 60000));
      setIsFinished(true);
      setIsPlaying(false);
      stateRef.current.isPlaying = false; // Sync update to avoid freeze
      lastActiveIdxRef.current = -1;
      lastUpdateElapsedRef.current = 0;
      return;
    }

    const activeIdx = curTokens.findIndex(t => expectedChars >= t.start && expectedChars < t.end);
    
    // Update state if word changed OR if 100ms passed to keep progress ticking smoothly, limiting re-renders
    if (activeIdx !== lastActiveIdxRef.current || (elapsed - lastUpdateElapsedRef.current) >= 100) {
      lastActiveIdxRef.current = activeIdx;
      lastUpdateElapsedRef.current = elapsed;
      setElapsedTime(elapsed);
    }

    requestRef.current = requestAnimationFrame(animate);
  };

  const togglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      stateRef.current.isPlaying = false; // Sync update to avoid freeze
      pauseTimeRef.current = elapsedTime;
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
      startTimeRef.current = null;
    } else {
      if (isFinished) {
        setElapsedTime(0);
        pauseTimeRef.current = 0;
        setIsFinished(false);
        setHasMarked(false);
        lastActiveIdxRef.current = -1;
        lastUpdateElapsedRef.current = 0;
      }
      setIsPlaying(true);
      stateRef.current.isPlaying = true; // Sync update to avoid freeze
      requestRef.current = requestAnimationFrame(animate);
    }
  };

  const togglePlayRef = useRef(togglePlay);
  useEffect(() => {
    togglePlayRef.current = togglePlay;
  }, [togglePlay]);

  const reset = () => {
    setIsPlaying(false);
    stateRef.current.isPlaying = false; // Sync update to avoid freeze
    setElapsedTime(0);
    pauseTimeRef.current = 0;
    startTimeRef.current = null;
    if (requestRef.current) cancelAnimationFrame(requestRef.current);
    setIsFinished(false);
    setHasMarked(false);
    lastActiveIdxRef.current = -1;
    lastUpdateElapsedRef.current = 0;
    if (containerRef.current) containerRef.current.scrollTo(0, 0);
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  };

  const markGoalAndNext = () => {
    if (!hasMarked) {
      setPagesRead((prev) => prev + 1);
      setHasMarked(true);
    }
    
    if (docInfo && currentPage < docInfo.totalPages) {
      handlePageChange(currentPage + 1);
    }
  };

  useEffect(() => {
    return () => {
      if (requestRef.current) cancelAnimationFrame(requestRef.current);
    };
  }, []);

  // Global spacebar listener to toggle play/pause
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === ' ') {
        const activeEl = document.activeElement;
        if (
          activeEl && 
          (activeEl.tagName === 'INPUT' || 
           activeEl.tagName === 'TEXTAREA' || 
           activeEl.getAttribute('contenteditable') === 'true')
        ) {
          return;
        }
        
        e.preventDefault();
        togglePlayRef.current();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  // Text change scroll reset handler
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 0;
    }
  }, [text, currentPage]);

  // Auto-scroll handler removed for manual scrolling freedom
  useEffect(() => {
    // Auto-scroll disabled per user request
  }, [activeTokenIndex, isPlaying]);

  const progressPercent = goal > 0 ? Math.min(100, Math.round((pagesRead / goal) * 100)) : 0;

  const getFeedbackMessage = () => {
    if (pagesRead === 0) return "오늘도 힘차게 독서를 시작해볼까요?";
    if (pagesRead < goal / 2) return "좋은 시작입니다! 조금씩 지식을 쌓아가고 있어요.";
    if (pagesRead < goal) return "반 이상 오셨네요! 훌륭합니다. 끝까지 화이팅!";
    if (pagesRead === goal) return "축하합니다! 오늘의 독서 목표를 모두 달성하셨어요. 대단해요!";
    return "목표를 초과 달성하셨네요! 오늘 학습한 내용이 분명 큰 힘이 될 거예요.";
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 font-sans p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-8">
        
        {/* Header */}
        <header className="flex items-center gap-3 pb-6 border-b border-slate-200">
          <div className="p-3 bg-indigo-600 rounded-xl shadow-sm">
            <BookOpen className="w-6 h-6 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">독서 마라톤</h1>
            <p className="text-sm text-slate-500 font-medium">Speed Reading & Goal Tracker</p>
          </div>
        </header>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
          
          {/* Left Column: Tracking & Settings */}
          <div className="xl:col-span-4 space-y-6">
            
            {/* Goal Tracker Card */}
            <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col gap-5">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold text-slate-800 flex items-center gap-2">
                  <Target className="w-5 h-5 text-indigo-500" />
                  오늘의 진행률
                </h2>
                <span className="text-2xl font-bold font-mono text-indigo-600">
                  {pagesRead} <span className="text-sm font-normal text-slate-400">/ {goal} P</span>
                </span>
              </div>
              
              <div className="h-4 w-full bg-slate-100 rounded-full overflow-hidden relative shadow-inner">
                <motion.div 
                  initial={{ width: 0 }}
                  animate={{ width: `${progressPercent}%` }}
                  transition={{ duration: 0.5, ease: 'easeOut' }}
                  className="h-full bg-indigo-500"
                />
              </div>
              
              <div className="p-3 bg-indigo-50/70 rounded-xl border border-indigo-100 flex gap-3 text-sm text-indigo-800 shadow-sm leading-relaxed">
                <Flag className="w-5 h-5 shrink-0 text-indigo-500 mt-0.5" />
                <p className="font-medium">{getFeedbackMessage()}</p>
              </div>
            </section>

            {/* Settings Card */}
            <section className="bg-white rounded-2xl p-6 shadow-sm border border-slate-100 flex flex-col gap-6">
              <h2 className="font-semibold text-slate-800 flex items-center gap-2">
                <Settings className="w-5 h-5 text-slate-500" />
                환경 설정
              </h2>
              
              <div className="space-y-6">
                <div className="space-y-4">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700 flex justify-between">
                      <span>목표 페이지 수 (하루)</span>
                      <span className="font-mono text-indigo-600 font-semibold">{goal} P</span>
                    </label>
                    <div className="relative">
                      <input
                        type="range"
                        min="1"
                        max="300"
                        value={goal}
                        onChange={(e) => setGoal(Number(e.target.value))}
                        className="w-full accent-indigo-600 h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer"
                      />
                      <div className="relative w-full h-4 mt-1">
                        {[50, 100, 150, 200, 250, 300].map(val => (
                          <span key={val} className="absolute text-[10px] text-slate-400 -translate-x-1/2" style={{ left: `${((val - 1) / 299) * 100}%` }}>
                            {val}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-slate-700 flex justify-between">
                      <span>속독 속도 (CPM)</span>
                      <span className="font-mono text-indigo-600 font-semibold">{cpm} <span className="text-xs text-slate-400">자/분</span></span>
                    </label>
                    <div className="relative">
                      <input
                        type="range"
                        min="100"
                        max="1500"
                        step="50"
                        value={cpm}
                        onChange={(e) => setCpm(Number(e.target.value))}
                        className="w-full accent-indigo-600 h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer"
                      />
                      <div className="relative w-full h-4 mt-1">
                        {[200, 300, 400, 500, 600, 700, 800, 900, 1000, 1100, 1200, 1300, 1400, 1500].map(val => (
                          <span key={val} className="absolute text-[9px] sm:text-[10px] text-slate-400 -translate-x-1/2" style={{ left: `${((val - 100) / 1400) * 100}%` }}>
                            {val}
                          </span>
                        ))}
                      </div>
                    </div>
                    <p className="text-xs text-slate-400 text-right mt-4">일반적인 속도: 약 400~500 CPM</p>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-100 mt-4">
                    <label className="text-sm font-medium text-slate-700 flex justify-between mt-4">
                      <span>글자 크기</span>
                      <span className="font-mono text-indigo-600 font-semibold">{fontSize} px</span>
                    </label>
                    <div className="relative">
                      <input
                        type="range"
                        min="8"
                        max="24"
                        step="1"
                        value={fontSize}
                        onChange={(e) => setFontSize(Number(e.target.value))}
                        className="w-full accent-indigo-600 h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-6 border-t border-slate-100 space-y-4">
                <div className="space-y-3">
                  <label className="text-sm font-medium text-slate-700">도서 정보</label>
                  <input
                    type="text"
                    value={bookTitle}
                    onChange={handleTitleChange}
                    placeholder="책 제목"
                    className="w-full p-2.5 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none placeholder:text-slate-400"
                  />
                  <input
                    type="text"
                    value={bookAuthor}
                    onChange={handleAuthorChange}
                    placeholder="작가명"
                    className="w-full p-2.5 text-sm text-slate-700 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-indigo-500 focus:outline-none placeholder:text-slate-400"
                  />
                </div>
              </div>

              <div className="pt-6 border-t border-slate-100 space-y-3">
                <label className="text-sm font-medium text-slate-700 flex justify-between items-end">
                  <span>내 서재에 추가하기</span>
                </label>
                
                <div 
                  className={`w-full p-4 border-2 border-dashed rounded-xl flex flex-col items-center justify-center transition-colors cursor-pointer group relative ${
                    isLoadingFile 
                      ? 'border-indigo-300 bg-indigo-50/50 cursor-wait' 
                      : 'border-slate-200 hover:border-indigo-400 hover:bg-slate-50'
                  }`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDrop}
                >
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handleFileChange} 
                    accept=".txt,.pdf,.docx" 
                    multiple
                    className="hidden" 
                  />
                  {/* @ts-ignore */}
                  <input 
                    type="file" 
                    ref={folderInputRef} 
                    onChange={handleFileChange} 
                    webkitdirectory="true"
                    directory="true"
                    multiple
                    className="hidden" 
                  />
                  {isLoadingFile ? (
                    <div className="flex flex-col items-center gap-2 text-indigo-600 py-4">
                      <Loader2 className="w-8 h-8 animate-spin" />
                      <span className="text-sm font-medium">파일을 분석 중...</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-3 text-slate-500 w-full py-2">
                      <div className="flex gap-4">
                        <button
                          onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
                          className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 transition-colors shadow-sm text-sm font-semibold"
                        >
                          <Upload className="w-4 h-4" />
                          파일로 찾기
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); folderInputRef.current?.click(); }}
                          className="flex items-center gap-2 px-4 py-2 bg-white border border-slate-200 rounded-lg hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 transition-colors shadow-sm text-sm font-semibold"
                        >
                          <FolderPlus className="w-4 h-4" />
                          폴더로 찾기
                        </button>
                      </div>
                      <div className="space-y-1 text-center mt-2">
                        <span className="text-sm font-semibold block text-slate-700">또는 여기에 파일이나 폴더를 드래그 하세요</span>
                        <span className="text-xs font-medium text-slate-400 block">지원 포맷: PDF, DOCX, TXT</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {library.length > 0 && (
                <div className="pt-6 border-t border-slate-100 space-y-3">
                  <div className="flex justify-between items-center">
                    <label className="text-sm font-medium text-slate-700">서재 목록 ({library.length})</label>
                    <button 
                      onClick={() => setIsLibraryModalOpen(true)}
                      className="text-xs bg-slate-100 text-slate-600 px-2.5 py-1.5 rounded-md hover:bg-slate-200 font-semibold"
                    >
                      전체 열기
                    </button>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-2 custom-scrollbar">
                    {library.slice(0, 5).map((file, i) => {
                      const fileId = `${file.name}_${file.size}`;
                      const isActive = activeFileId === fileId;
                      const savedProgress = localStorage.getItem(`speed_reader_${file.name}_${file.size}`);
                      const lastReadPage = savedProgress ? JSON.parse(savedProgress).currentPage : null;
                      
                      const savedMetaString = localStorage.getItem(`speed_reader_meta_${fileId}`);
                      const fallbackMeta = savedMetaString ? JSON.parse(savedMetaString) : {};
                      const meta = bookMetadata[fileId] || fallbackMeta;
                      const displayTitle = meta.title || file.name.replace(/\.[^/.]+$/, "");
                      
                      return (
                        <div 
                          key={i}
                          onClick={() => selectBook(file)}
                          className={`p-3 rounded-xl border cursor-pointer transition-all flex justify-between items-center gap-3 group relative ${
                            isActive 
                              ? 'bg-indigo-50 border-indigo-200 shadow-sm' 
                              : 'bg-white border-slate-100 hover:border-indigo-300 hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0 flex-1">
                            <BookOpen className={`w-5 h-5 shrink-0 ${isActive ? 'text-indigo-600' : 'text-slate-400'}`} />
                            <div className="flex-1 min-w-0">
                              <p className={`text-sm font-semibold truncate ${isActive ? 'text-indigo-900' : 'text-slate-700'}`}>
                                {displayTitle}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5">
                                <p className="text-[11px] text-slate-400 font-medium truncate">
                                  {(file.size / 1024).toFixed(1)} KB
                                </p>
                                {lastReadPage && (
                                  <span className="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded-sm font-semibold">
                                    {lastReadPage}P
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={(e) => removeFileFromLibrary(e, file)}
                            className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg hidden group-hover:block transition-colors shrink-0"
                            title="서재에서 제거"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

            </section>

          </div>

          {/* Right Column: Speed Reader */}
          <div className="xl:col-span-8 flex flex-col gap-4">
            <section className="bg-white rounded-2xl flex-1 shadow-sm border border-slate-100 flex flex-col overflow-hidden min-h-[500px] xl:min-h-[600px]">
              
              {/* Reader Header / Controls */}
              <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <button 
                    onClick={togglePlay}
                    className="flex items-center justify-center w-12 h-12 bg-indigo-600 hover:bg-indigo-700 text-white rounded-full transition-all shadow-md hover:shadow-lg focus:outline-none focus:ring-4 focus:ring-indigo-200 active:scale-95"
                    aria-label={isPlaying ? "일시정지" : "시작"}
                  >
                    {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-1" />}
                  </button>
                  <button 
                    onClick={reset}
                    className="p-3 text-slate-500 hover:bg-slate-200 hover:text-slate-700 rounded-full transition-colors active:scale-95"
                    title="처음부터 다시"
                  >
                    <RotateCcw className="w-5 h-5" />
                  </button>
                  {docInfo && docInfo.totalPages > 1 && (
                    <div className="px-3 py-1.5 bg-slate-100 rounded-lg text-sm font-semibold flex items-center gap-1 text-slate-600">
                      <FileText className="w-4 h-4" />
                      <span>{currentPage} / {docInfo.totalPages}</span>
                    </div>
                  )}
                </div>

                {isFinished && (
                  <motion.button
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    onClick={markGoalAndNext}
                    disabled={hasMarked && (!docInfo || currentPage >= docInfo.totalPages)}
                    className={`flex items-center gap-2 px-5 py-2.5 rounded-full font-semibold transition-all shadow-sm active:scale-95 text-sm ${
                      hasMarked && (!docInfo || currentPage >= docInfo.totalPages)
                        ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                        : 'bg-emerald-500 hover:bg-emerald-600 text-white hover:shadow-md'
                    }`}
                  >
                    <CheckCircle2 className="w-5 h-5" />
                    <span>
                      {docInfo && currentPage < docInfo.totalPages 
                        ? (!hasMarked ? "1 P 달성 및 다음" : "다음 페이지") 
                        : (!hasMarked ? "1 P 달성 기록" : "기록 완료됨")}
                    </span>
                  </motion.button>
                )}
              </div>

              {/* Reader Display */}
              <div 
                ref={containerRef}
                className="p-8 md:p-12 overflow-y-auto flex-1 bg-white relative"
              >
                <div className="max-w-prose mx-auto mb-12 select-none">
                  <div className="text-center mb-8">
                    <h2 className="text-2xl font-bold text-slate-800 tracking-tight">{bookTitle}</h2>
                    <p className="text-sm text-slate-500 mt-2 font-medium">{bookAuthor}</p>
                  </div>

                  {docInfo && docInfo.totalPages > 1 && (
                    <div className="flex flex-col items-center py-4 px-6 bg-slate-50/50 rounded-2xl border border-slate-100 max-w-sm mx-auto shadow-sm">
                      <label className="text-sm font-semibold text-slate-600 mb-3 flex items-center justify-between w-full">
                        <span>시작 위치 변경</span>
                        <span className="text-xs text-slate-400 font-normal">총 {docInfo.totalPages}P</span>
                      </label>
                      <div className="flex gap-2 items-center w-full justify-center">
                        <input
                          type="number"
                          min="1"
                          max={docInfo.totalPages}
                          value={currentPage}
                          onChange={(e) => handlePageChange(Number(e.target.value))}
                          className="w-24 p-2 text-center text-base font-bold text-indigo-700 bg-white border-2 border-indigo-100 rounded-xl focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 focus:outline-none transition-all"
                        />
                        <span className="text-sm text-slate-500 font-medium">/ {docInfo.totalPages} P</span>
                      </div>
                    </div>
                  )}
                </div>

                <div 
                  className="max-w-prose mx-auto leading-loose md:leading-[2.2] font-medium tracking-tight text-slate-800 whitespace-pre-wrap word-break-keep-all"
                  style={{ fontSize: `${fontSize}px` }}
                >
                  {tokens.map((tok, i) => {
                    const isRead = currentChars >= tok.end;
                    const isActive = currentChars >= tok.start && currentChars < tok.end;
                    
                    if (!tok.isWord) {
                      return <span key={i}>{tok.text}</span>;
                    }

                    return (
                      <span
                        key={i}
                        data-tok-id={i}
                        className={isActive ? "text-indigo-700 underline" : ""}
                        style={isActive ? { textDecorationThickness: '2px', textUnderlineOffset: '4px' } : undefined}
                      >
                        {tok.text}
                      </span>
                    );
                  })}
                </div>

                {docInfo && (
                  <div className="max-w-prose mx-auto mt-16 pt-8 border-t border-slate-100 flex flex-col items-center pb-8">
                    {isFinished ? (
                      <motion.button
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        onClick={markGoalAndNext}
                        disabled={hasMarked && (currentPage >= docInfo.totalPages)}
                        className={`flex items-center gap-3 px-8 py-4 rounded-2xl font-bold transition-all text-lg shadow-sm ${
                          hasMarked && (currentPage >= docInfo.totalPages)
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                            : 'bg-emerald-500 hover:bg-emerald-600 text-white shadow-emerald-200 shadow-xl border border-emerald-400'
                        }`}
                      >
                        <CheckCircle2 className="w-6 h-6" />
                        <span>
                          {currentPage < docInfo.totalPages 
                            ? (!hasMarked ? "다 읽었습니다! 달성 기록 및 다음 페이지" : "다음 페이지 넘기기") 
                            : (!hasMarked ? "마지막 페이지 달성 기록" : "모든 페이지를 다 읽었습니다!")}
                        </span>
                      </motion.button>
                    ) : (
                      <div className="text-center space-y-4">
                        <button
                          onClick={markGoalAndNext}
                          disabled={hasMarked && (currentPage >= docInfo.totalPages)}
                          className={`flex items-center gap-2 px-6 py-3 rounded-xl font-bold transition-all text-base border-2 mx-auto ${
                            hasMarked && (currentPage >= docInfo.totalPages)
                              ? 'border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed' 
                              : 'border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50 text-slate-600 hover:text-indigo-700'
                          }`}
                        >
                          <span>
                            {currentPage < docInfo.totalPages ? "지금 바로 다음 페이지로 넘어가기" : "마지막 페이지입니다"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              
              {/* Timeline scrub area */}
              <div className="h-1.5 bg-slate-100 w-full relative group">
                <div 
                  className="h-full bg-indigo-500 transition-all duration-100 ease-linear overflow-hidden relative"
                  style={{ width: `${totalChars > 0 ? (currentChars / totalChars) * 100 : 0}%` }}
                >
                  <div className="absolute top-0 right-0 bottom-0 w-8 bg-gradient-to-r from-transparent to-white/30" />
                </div>
              </div>

            </section>
          </div>

        </div>
      </div>

      {isLibraryModalOpen && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <motion.div 
            initial={{ opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            className="bg-white rounded-2xl shadow-xl w-full max-w-2xl overflow-hidden flex flex-col max-h-[85vh]"
          >
            <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <div className="flex items-center gap-2">
                <Library className="w-5 h-5 text-indigo-600" />
                <h3 className="text-lg font-bold text-slate-800">서재 전체 목록</h3>
                <span className="bg-indigo-100 text-indigo-700 text-xs font-bold px-2 py-0.5 rounded-full ml-2">
                  {library.length}권
                </span>
              </div>
              <button 
                onClick={() => setIsLibraryModalOpen(false)}
                className="p-2 text-slate-400 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-5 custom-scrollbar bg-slate-50/30">
              {library.length === 0 ? (
                <div className="text-center py-12 text-slate-500">
                  <Library className="w-12 h-12 mx-auto text-slate-300 mb-3" />
                  <p className="font-semibold">서재에 책이 없습니다.</p>
                  <p className="text-sm mt-1 text-slate-400">PDF, DOCX, TXT 파일을 추가해보세요.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {library.map((file, i) => {
                    const fileId = `${file.name}_${file.size}`;
                    const isActive = activeFileId === fileId;
                    const savedProgress = localStorage.getItem(`speed_reader_${file.name}_${file.size}`);
                    const lastReadPage = savedProgress ? JSON.parse(savedProgress).currentPage : null;
                    const savedMetaString = localStorage.getItem(`speed_reader_meta_${fileId}`);
                    const fallbackMeta = savedMetaString ? JSON.parse(savedMetaString) : {};
                    const meta = bookMetadata[fileId] || fallbackMeta;
                    
                    return (
                      <div 
                        key={i}
                        onClick={() => {
                          selectBook(file);
                          setIsLibraryModalOpen(false);
                        }}
                        className={`p-4 rounded-xl border-2 cursor-pointer transition-all flex flex-col justify-between group relative h-32 ${
                          isActive 
                            ? 'bg-indigo-50 border-indigo-200 shadow-sm' 
                            : 'bg-white border-slate-100 hover:border-indigo-300 hover:shadow-md'
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <div className={`p-2 rounded-lg shrink-0 ${isActive ? 'bg-indigo-100 text-indigo-600' : 'bg-slate-100 text-slate-500'}`}>
                            <BookOpen className="w-5 h-5" />
                          </div>
                          <div className="flex-1 min-w-0 pt-0.5">
                            <p className={`text-sm font-bold truncate ${isActive ? 'text-indigo-900' : 'text-slate-800'}`}>
                              {meta.title || file.name.replace(/\.[^/.]+$/, "")}
                            </p>
                            <p className="text-xs text-slate-400 mt-1 truncate">
                              {meta.author || "작자 미상"} • {(file.size / 1024 / 1024).toFixed(2)} MB
                            </p>
                          </div>
                        </div>
                        
                        <div className="flex justify-between items-center mt-4">
                          {lastReadPage ? (
                            <span className="text-[11px] bg-slate-200 text-slate-700 px-2 py-1 rounded font-semibold whitespace-nowrap">
                              {lastReadPage}P 읽는 중
                            </span>
                          ) : (
                            <span className="text-[11px] bg-emerald-100 text-emerald-700 px-2 py-1 rounded font-semibold">
                              새로운 책
                            </span>
                          )}
                          <button
                            onClick={(e) => removeFileFromLibrary(e, file)}
                            className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded-lg opacity-0 group-hover:opacity-100 transition-all"
                            title="서재에서 제거"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </div>
  );
}
