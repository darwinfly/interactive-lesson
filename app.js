/**
 * 互動式英文教案 - 高職特教班專用網頁應用程式 JavaScript 核心邏輯
 * 包含：語音合成 (TTS)、網頁音效合成、六大單元互動模組
 */

document.addEventListener('DOMContentLoaded', () => {

  // ==========================================================================
  // 1. 全局配置與狀態管理
  // ==========================================================================
  const state = {
    currentScreen: 'screen-dashboard',
    tts: {
      speed: 0.8,
      volume: 0.8,
      voice: null
    },
    rhythm: {
      isPlaying: false,
      intervalId: null,
      currentBeat: 0,
      bpm: 100,
      lyricsTimer: null
    },
    sorting: {
      selectedItem: null // 用於點擊分類輔助
    },
    matching: {
      selectedLeft: null,
      lines: [], // 已完成的連線 { leftId, rightId, matchVal, color }
      isDrawing: false
    },
    bingo: {
      items: [
        { id: 'hello', text: 'Hello', emoji: '👋', type: 'greeting' },
        { id: 'name', text: 'Name', emoji: '📛', type: 'work' },
        { id: 'job', text: 'Job', emoji: '💼', type: 'work' },
        { id: 'chart', text: 'Chart', emoji: '📊', type: 'work' },
        { id: 'clerk', text: 'Clerk', emoji: '🏪', type: 'work' },
        { id: 'baker', text: 'Baker', emoji: '🥖', type: 'work' },
        { id: 'assistant', text: 'Assistant', emoji: '🏢', type: 'work' },
        { id: 'pie', text: 'Pie Chart', emoji: '🍕', type: 'work' },
        { id: 'bar', text: 'Bar Chart', emoji: '📈', type: 'work' }
      ],
      boardState: Array(9).fill(false), // 記錄每個格子是否被點選
      calledItems: [] // 已被抽出的單字
    }
  };

  // ==========================================================================
  // 2. WEB AUDIO API 音效合成器 (免外部音檔，支援離線及 local 執行)
  // ==========================================================================
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

  // 基礎波形發聲器
  function playTone(freq, type, duration, volume = 0.5) {
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gainNode = audioCtx.createGain();
    
    osc.type = type;
    osc.frequency.value = freq;
    
    gainNode.gain.setValueAtTime(volume, audioCtx.currentTime);
    // 漸弱避免爆音
    gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    
    osc.connect(gainNode);
    gainNode.connect(audioCtx.destination);
    
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }

  // 1. 敲鼓 (Kick Drum) 聲
  function playDrumSound() {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);

    osc.frequency.setValueAtTime(120, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
    
    gain.gain.setValueAtTime(0.8, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.3);
    
    osc.start();
    osc.stop(audioCtx.currentTime + 0.3);
  }

  // 2. 沙鈴 (Shaker) 聲
  function playShakerSound() {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const bufferSize = audioCtx.sampleRate * 0.1; // 0.1秒
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    
    // 生成白噪音
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    
    const noiseNode = audioCtx.createBufferSource();
    noiseNode.buffer = buffer;
    
    // 高通濾波器模擬沙沙聲
    const filter = audioCtx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 5000;
    
    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.4, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + 0.15);
    
    noiseNode.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    
    noiseNode.start();
    noiseNode.stop(audioCtx.currentTime + 0.15);
  }

  // 3. 正確叮咚聲
  function playCorrectSound() {
    playTone(523.25, 'sine', 0.15, 0.4); // C5
    setTimeout(() => {
      playTone(659.25, 'sine', 0.3, 0.4); // E5
    }, 100);
  }

  // 4. 錯誤嗶嗶聲
  function playWrongSound() {
    playTone(220, 'triangle', 0.25, 0.5); // A3
    setTimeout(() => {
      playTone(180, 'triangle', 0.3, 0.5); // F3
    }, 150);
  }

  // 5. 賓果連線大慶祝
  function playBingoWinSound() {
    const notes = [261.63, 329.63, 392.00, 523.25, 659.25, 783.99, 1046.50]; // C4 major arpeggio
    notes.forEach((freq, idx) => {
      setTimeout(() => {
        playTone(freq, 'sine', 0.4, 0.3);
      }, idx * 100);
    });
  }

  // ==========================================================================
  // 3. TTS 語音朗讀合成器 (Web Speech API)
  // ==========================================================================
  function initTTS() {
    if (!('speechSynthesis' in window)) {
      console.warn('此瀏覽器不支援 Web Speech API 語音合成。');
      return;
    }
    
    // 更新設定
    const speedSelect = document.getElementById('tts-speed');
    const volumeSlider = document.getElementById('tts-volume');
    
    if (speedSelect) state.tts.speed = parseFloat(speedSelect.value);
    if (volumeSlider) state.tts.volume = parseFloat(volumeSlider.value);
    
    speedSelect.addEventListener('change', (e) => {
      state.tts.speed = parseFloat(e.target.value);
    });
    
    volumeSlider.addEventListener('input', (e) => {
      state.tts.volume = parseFloat(e.target.value);
    });

    // 尋找適合的英文發音人
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      // 優先選擇 Google US English, 或者一般的 en-US / en-GB
      state.tts.voice = voices.find(v => v.lang === 'en-US' && v.name.includes('Google')) ||
                        voices.find(v => v.lang === 'en-US') ||
                        voices.find(v => v.lang.startsWith('en')) ||
                        voices[0];
    };
    
    loadVoices();
    if (window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  function speakText(text) {
    if (!('speechSynthesis' in window)) return;
    
    // 停止當前所有朗讀
    window.speechSynthesis.cancel();
    
    const utterance = new SpeechSynthesisUtterance(text);
    if (state.tts.voice) {
      utterance.voice = state.tts.voice;
    }
    utterance.lang = 'en-US';
    utterance.rate = state.tts.speed;
    utterance.volume = state.tts.volume;
    
    window.speechSynthesis.speak(utterance);
    return utterance;
  }

  // ==========================================================================
  // 4. 畫面導覽邏輯
  // ==========================================================================
  const navButtons = document.querySelectorAll('.nav-btn');
  const screenPanels = document.querySelectorAll('.screen-panel');
  const linkActButtons = document.querySelectorAll('.link-act-btn');

  function showScreen(screenId) {
    // 停止律動暖身音樂與定時器
    stopRhythm();
    
    // 切換面板 active
    screenPanels.forEach(panel => {
      if (panel.id === screenId) {
        panel.classList.add('active');
      } else {
        panel.classList.remove('active');
      }
    });

    // 更新導覽列選取狀態
    navButtons.forEach(btn => {
      if (btn.getAttribute('data-target') === screenId) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    state.currentScreen = screenId;
    
    // 如果是連連看頁面，初始化 canvas
    if (screenId === 'screen-act13') {
      setTimeout(initMatchingCanvas, 100);
    }
  }

  navButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-target');
      showScreen(target);
    });
  });

  linkActButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-target');
      showScreen(target);
    });
  });

  document.getElementById('logo-dashboard-btn').addEventListener('click', () => {
    showScreen('screen-dashboard');
  });

  // ==========================================================================
  // 5. 單元 1.1: 律動暖身 (Hello Beat!)
  // ==========================================================================
  const playRhythmBtn = document.getElementById('play-rhythm-btn');
  const stopRhythmBtn = document.getElementById('stop-rhythm-btn');
  const lyricLines = document.querySelectorAll('.lyric-line');
  const dancer = document.getElementById('dancer');
  
  // 敲擊樂器互動
  document.getElementById('drum-sound-btn').addEventListener('click', () => {
    playDrumSound();
    animateDancerOnce();
  });
  document.getElementById('shaker-sound-btn').addEventListener('click', () => {
    playShakerSound();
    animateDancerOnce();
  });

  function animateDancerOnce() {
    dancer.classList.add('bounce');
    setTimeout(() => {
      dancer.classList.remove('bounce');
    }, 150);
  }

  // 律動定時播放主迴圈
  function playRhythm() {
    if (state.rhythm.isPlaying) return;
    state.rhythm.isPlaying = true;
    state.rhythm.currentBeat = 0;
    
    playRhythmBtn.disabled = true;
    playRhythmBtn.innerText = '🎵 播放中...';

    // 播放語音朗讀韻文 (異步)
    const lyricText = "Hello, hello, hello! Hello, how are you? Hello, hello, hello! It is nice to meet you!";
    const utterance = speakText(lyricText);

    // 節奏視覺與模擬敲鼓循環
    const beatInterval = 60000 / state.bpm; // BPM 100
    
    state.rhythm.intervalId = setInterval(() => {
      const beat = state.rhythm.currentBeat % 4;
      
      // 更新視覺節奏點
      document.querySelectorAll('.beat-dot').forEach((dot, idx) => {
        if (idx === beat) {
          dot.classList.add('active');
        } else {
          dot.classList.remove('active');
        }
      });

      // 拍點 0 敲鼓，拍點 2 搖沙鈴
      if (beat === 0) {
        playDrumSound();
      } else if (beat === 2) {
        playShakerSound();
      }
      
      // 舞者跳舞
      dancer.classList.toggle('bounce');
      
      state.rhythm.currentBeat++;
    }, beatInterval);

    // 歌詞行滾動同步 (每 2 秒切換一行，搭配口說節奏)
    let lyricIdx = 0;
    const highlightLyric = () => {
      lyricLines.forEach((line, idx) => {
        if (idx === lyricIdx) {
          line.classList.add('active');
        } else {
          line.classList.remove('active');
        }
      });
      lyricIdx = (lyricIdx + 1) % lyricLines.length;
    };
    
    highlightLyric();
    state.rhythm.lyricsTimer = setInterval(highlightLyric, 2400);

    // 如果語音唸完，自動循環或停止
    if (utterance) {
      utterance.onend = () => {
        // 重置歌詞或重複播放
      };
    }
  }

  function stopRhythm() {
    if (!state.rhythm.isPlaying) return;
    state.rhythm.isPlaying = false;
    
    clearInterval(state.rhythm.intervalId);
    clearInterval(state.rhythm.lyricsTimer);
    window.speechSynthesis.cancel();
    
    playRhythmBtn.disabled = false;
    playRhythmBtn.innerText = '▶️ 播放音樂 & 韻文';

    // 清除視覺高亮
    document.querySelectorAll('.beat-dot').forEach(dot => dot.classList.remove('active'));
    lyricLines.forEach(line => line.classList.remove('active'));
    dancer.classList.remove('bounce');
  }

  playRhythmBtn.addEventListener('click', playRhythm);
  stopRhythmBtn.addEventListener('click', stopRhythm);


  // ==========================================================================
  // 6. 單元 1.2: 視覺單字卡與分類大作戰
  // ==========================================================================
  // 語音朗讀單字卡
  document.querySelectorAll('.speak-word-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation(); // 阻止卡片翻轉
      const word = btn.getAttribute('data-word');
      speakText(word);
    });
  });

  // 單字卡點擊翻轉 (手動點擊翻牌，替代 hover)
  document.querySelectorAll('.flip-card').forEach(card => {
    card.addEventListener('click', () => {
      card.classList.toggle('flipped');
    });
  });

  /* --- 分類遊戲拖放 (Drag & Drop) 及點擊移動邏輯 --- */
  const dragItems = document.querySelectorAll('.drag-item');
  const buckets = document.querySelectorAll('.bucket');
  const itemsPool = document.getElementById('items-pool');

  // 初始化拖曳事件
  dragItems.forEach(item => {
    item.addEventListener('dragstart', (e) => {
      item.classList.add('dragging');
      e.dataTransfer.setData('text/plain', item.id);
    });

    item.addEventListener('dragend', () => {
      item.classList.remove('dragging');
    });

    // 特教輔助：點擊選取機制 (點擊單字 -> 點擊籃子)
    item.addEventListener('click', (e) => {
      e.stopPropagation();
      
      // 朗讀該字
      const word = item.getAttribute('data-word');
      speakText(word);

      // 選取狀態切換
      if (state.sorting.selectedItem === item) {
        item.classList.remove('selected-for-move');
        state.sorting.selectedItem = null;
      } else {
        if (state.sorting.selectedItem) {
          state.sorting.selectedItem.classList.remove('selected-for-move');
        }
        item.classList.add('selected-for-move');
        state.sorting.selectedItem = item;
      }
    });
  });

  buckets.forEach(bucket => {
    bucket.addEventListener('dragover', (e) => {
      e.preventDefault();
      bucket.classList.add('drag-over');
    });

    bucket.addEventListener('dragleave', () => {
      bucket.classList.remove('drag-over');
    });

    bucket.addEventListener('drop', (e) => {
      e.preventDefault();
      bucket.classList.remove('drag-over');
      const itemId = e.dataTransfer.getData('text/plain');
      const item = document.getElementById(itemId);
      if (item) {
        bucket.querySelector('.bucket-slots').appendChild(item);
        playShakerSound(); // 提供敲擊音效回饋
      }
    });

    // 點擊籃子移動被選取的單字
    bucket.addEventListener('click', () => {
      if (state.sorting.selectedItem) {
        bucket.querySelector('.bucket-slots').appendChild(state.sorting.selectedItem);
        state.sorting.selectedItem.classList.remove('selected-for-move');
        state.sorting.selectedItem = null;
        playShakerSound();
      }
    });
  });

  // 點擊大廳(Pool)可以移回單字
  itemsPool.addEventListener('click', () => {
    if (state.sorting.selectedItem) {
      itemsPool.appendChild(state.sorting.selectedItem);
      state.sorting.selectedItem.classList.remove('selected-for-move');
      state.sorting.selectedItem = null;
      playShakerSound();
    }
  });

  // 檢查分類結果
  document.getElementById('check-sorting-btn').addEventListener('click', () => {
    let allCorrect = true;
    let itemsChecked = 0;

    buckets.forEach(bucket => {
      const expectedCat = bucket.getAttribute('data-category');
      const slottedItems = bucket.querySelectorAll('.drag-item');
      
      slottedItems.forEach(item => {
        itemsChecked++;
        const itemCat = item.getAttribute('data-category');
        
        if (itemCat === expectedCat) {
          // 正確：綠色外框與圖示
          item.style.borderColor = 'var(--color-success)';
          item.style.backgroundColor = 'var(--color-success-bg)';
        } else {
          // 錯誤：紅色外框，並彈回首頁池
          allCorrect = false;
          item.style.borderColor = 'var(--color-secondary)';
          item.style.backgroundColor = 'var(--color-secondary-bg)';
          
          // 1秒後彈回
          setTimeout(() => {
            itemsPool.appendChild(item);
            item.style.borderColor = '';
            item.style.backgroundColor = '';
          }, 1000);
        }
      });
    });

    if (itemsChecked === 4 && allCorrect) {
      playCorrectSound();
      // 朗讀鼓勵的話
      speakText("Wonderful! All correct!");
      alert('🌟 太棒了！所有的單字都分類正確囉！');
    } else if (itemsChecked < 4) {
      speakText("Please classify all words.");
      alert('💡 還有單字沒有被分類喔，請繼續加油！');
    } else {
      playWrongSound();
      speakText("Try again.");
    }
  });

  // 重置分類
  document.getElementById('reset-sorting-btn').addEventListener('click', () => {
    const items = Array.from(document.querySelectorAll('.drag-item'));
    items.forEach(item => {
      itemsPool.appendChild(item);
      item.style.borderColor = '';
      item.style.backgroundColor = '';
      item.classList.remove('selected-for-move');
    });
    state.sorting.selectedItem = null;
    playShakerSound();
  });


  // ==========================================================================
  // 7. 單元 1.3: 單字與圖片連連看
  // ==========================================================================
  const canvas = document.getElementById('matching-canvas');
  const ctx = canvas.getContext('2d');
  const leftCol = document.getElementById('match-left-col');
  const rightCol = document.getElementById('match-right-col');
  const matchNodes = document.querySelectorAll('.match-node');

  function initMatchingCanvas() {
    const rect = document.getElementById('matching-board').getBoundingClientRect();
    canvas.width = rect.width;
    canvas.height = rect.height;
    drawMatchingLines();
  }

  // 監聽視窗縮放重新繪製連線
  window.addEventListener('resize', () => {
    if (state.currentScreen === 'screen-act13') {
      initMatchingCanvas();
    }
  });

  // 點擊連線節點邏輯
  matchNodes.forEach(node => {
    node.addEventListener('click', () => {
      if (node.classList.contains('matched')) return;

      const isWord = node.classList.contains('match-word');
      
      if (isWord) {
        // 點選左側單字
        // 語音發音
        const wordVal = node.getAttribute('data-match');
        speakText(wordVal);

        if (state.matching.selectedLeft) {
          state.matching.selectedLeft.classList.remove('selected');
        }
        node.classList.add('selected');
        state.matching.selectedLeft = node;
      } else {
        // 點選右側圖片
        if (!state.matching.selectedLeft) {
          speakText("Please select a word first.");
          alert('💡 請先點選左邊的英文單字喔！');
          return;
        }

        const leftVal = state.matching.selectedLeft.getAttribute('data-match');
        const rightVal = node.getAttribute('data-match');

        if (leftVal === rightVal) {
          // 配對成功！
          playCorrectSound();
          state.matching.selectedLeft.classList.remove('selected');
          state.matching.selectedLeft.classList.add('matched');
          node.classList.add('matched');

          // 保存連線座標
          saveLineConnection(state.matching.selectedLeft, node, 'var(--color-success)');
          
          state.matching.selectedLeft = null;
          updateMatchingScore();
        } else {
          // 配對失敗
          playWrongSound();
          const oldLeft = state.matching.selectedLeft;
          oldLeft.classList.remove('selected');
          state.matching.selectedLeft = null;
          
          // 畫一條紅色暫時線
          drawTemporaryErrorLine(oldLeft, node);
        }
      }
    });
  });

  // 取得節點子彈點的中心座標 (相對於 Canvas)
  function getNodeBulletCoords(nodeElement) {
    const boardRect = document.getElementById('matching-board').getBoundingClientRect();
    const bullet = nodeElement.querySelector('.node-bullet');
    const bulletRect = bullet.getBoundingClientRect();

    return {
      x: (bulletRect.left + bulletRect.width / 2) - boardRect.left,
      y: (bulletRect.top + bulletRect.height / 2) - boardRect.top
    };
  }

  function saveLineConnection(leftNode, rightNode, color) {
    const p1 = getNodeBulletCoords(leftNode);
    const p2 = getNodeBulletCoords(rightNode);
    
    state.matching.lines.push({
      leftId: leftNode.id,
      rightId: rightNode.id,
      x1: p1.x,
      y1: p1.y,
      x2: p2.x,
      y2: p2.y,
      color: color
    });
    
    drawMatchingLines();
  }

  function drawMatchingLines() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    
    // 繪製所有保存的正確線條
    state.matching.lines.forEach(line => {
      // 每次重繪需重新讀取最新 DOM 座標 (防縮放偏差)
      const leftEl = document.getElementById(line.leftId);
      const rightEl = document.getElementById(line.rightId);
      if (leftEl && rightEl) {
        const p1 = getNodeBulletCoords(leftEl);
        const p2 = getNodeBulletCoords(rightEl);
        
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = line.color;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.stroke();
      }
    });
  }

  function drawTemporaryErrorLine(leftNode, rightNode) {
    const p1 = getNodeBulletCoords(leftNode);
    const p2 = getNodeBulletCoords(rightNode);
    
    let alpha = 1.0;
    const fadeOut = () => {
      drawMatchingLines(); // 清除重繪正確線
      
      // 繪製漸淡紅色錯誤線
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = `rgba(255, 118, 117, ${alpha})`;
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.stroke();

      alpha -= 0.1;
      if (alpha > 0) {
        requestAnimationFrame(fadeOut);
      } else {
        drawMatchingLines();
      }
    };
    fadeOut();
  }

  function updateMatchingScore() {
    const matchedCount = document.querySelectorAll('.match-word.matched').length;
    const scoreDisplay = document.getElementById('matching-score');
    scoreDisplay.innerText = `完成度：${matchedCount} / 4`;
    
    if (matchedCount === 4) {
      setTimeout(() => {
        speakText("Good job! Match completed!");
        alert('🎉 恭喜！你順利連線所有單字！');
      }, 500);
    }
  }

  // 重置連連看
  document.getElementById('reset-matching-btn').addEventListener('click', () => {
    state.matching.lines = [];
    state.matching.selectedLeft = null;
    
    matchNodes.forEach(node => {
      node.classList.remove('matched', 'selected');
    });
    
    initMatchingCanvas();
    updateMatchingScore();
    playShakerSound();
  });


  // ==========================================================================
  // 8. 單元 2.1: 語境漫畫閱讀 (Comic Speech)
  // ==========================================================================
  const comicBubbles = document.querySelectorAll('.clickable-bubble');
  
  comicBubbles.forEach(bubble => {
    bubble.addEventListener('click', () => {
      const sentence = bubble.getAttribute('data-sentence');
      speakText(sentence);
      
      // 特效：點擊泡泡時發光
      bubble.style.boxShadow = '0 0 20px var(--color-warning)';
      setTimeout(() => {
        bubble.style.boxShadow = '';
      }, 600);
    });
  });


  // ==========================================================================
  // 9. 單元 2.2: 角色扮演識別證生成器
  // ==========================================================================
  const badgeCard = document.getElementById('badge-card');
  const nameInput = document.getElementById('student-name-input');
  const presetNames = document.querySelectorAll('.preset-name-tag');
  const badgeValName = document.getElementById('badge-val-name');
  const badgeValJob = document.getElementById('badge-val-job');
  const badgeValChart = document.getElementById('badge-val-chart');
  const badgeAvatar = document.getElementById('badge-avatar');
  const generateBadgeBtn = document.getElementById('generate-badge-btn');
  const badgeSpeakBtn = document.getElementById('badge-speak-btn');
  const speechSubtitles = document.getElementById('badge-speech-subtitles');

  // 快速點選預設名字
  presetNames.forEach(tag => {
    tag.addEventListener('click', () => {
      nameInput.value = tag.innerText;
      speakText(tag.innerText);
    });
  });

  // 生成識別證
  generateBadgeBtn.addEventListener('click', () => {
    const name = nameInput.value.trim() || 'Kevin';
    const job = document.querySelector('input[name="student-job"]:checked').value;
    const chart = document.querySelector('input[name="student-chart"]:checked').value;

    // 更新頭像
    let avatar = '👤';
    if (job === 'Clerk') avatar = '🏪';
    if (job === 'Baker') avatar = '🥖';
    if (job === 'Assistant') avatar = '💼';

    // 填寫識別證內容
    badgeValName.innerText = name;
    badgeValJob.innerText = job;
    badgeValChart.innerText = chart;
    badgeAvatar.innerText = avatar;

    // 播放生成音效與微動畫
    playCorrectSound();
    badgeCard.style.transform = 'scale(1.1) rotate(2deg)';
    setTimeout(() => {
      badgeCard.style.transform = '';
    }, 400);

    // 拼裝自我介紹英文句子
    const sentence = `Hello, my name is ${name}. My job is a ${job}. Look at my ${chart}!`;
    speechSubtitles.innerHTML = `“Hello, my name is <strong style="color: var(--color-secondary);">${name}</strong>. My job is a <strong style="color: var(--color-primary);">${job}</strong>. Look at my <strong style="color: var(--color-success);">${chart}</strong>!”`;
    
    // 自動念一遍
    speakText(sentence);
  });

  // 自我介紹按鈕
  badgeSpeakBtn.addEventListener('click', () => {
    const name = badgeValName.innerText;
    const job = badgeValJob.innerText;
    const chart = badgeValChart.innerText;
    
    const sentence = `Hello, my name is ${name}. My job is a ${job}. Look at my ${chart}!`;
    speakText(sentence);
    
    badgeSpeakBtn.classList.add('animate-bounce');
    setTimeout(() => {
      badgeSpeakBtn.classList.remove('animate-bounce');
    }, 1000);
  });


  // ==========================================================================
  // 10. 單元 2.3: 綜合評量 — 3x3 賓果挑戰
  // ==========================================================================
  const bingoGrid = document.getElementById('bingo-grid-board');
  const bingoWinScreen = document.getElementById('bingo-win-screen');
  const bingoLineDisplay = document.getElementById('bingo-line-count-display');
  const randomPromptBtn = document.getElementById('bingo-random-prompt-btn');
  const currentPromptText = document.getElementById('bingo-current-prompt-text');
  const repeatVoiceBtn = document.getElementById('bingo-repeat-voice-btn');

  // 洗牌陣列函數
  function shuffleArray(array) {
    const newArr = [...array];
    for (let i = newArr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [newArr[i], newArr[j]] = [newArr[j], newArr[i]];
    }
    return newArr;
  }

  // 初始化賓果九宮格
  function initBingoBoard() {
    bingoGrid.innerHTML = '';
    state.bingo.boardState = Array(9).fill(false);
    state.bingo.calledItems = [];
    bingoLineDisplay.innerText = '目前連線：0 條線';
    currentPromptText.innerText = '---';
    repeatVoiceBtn.disabled = true;
    bingoWinScreen.classList.remove('active');

    // 隨機打亂九個物件
    const shuffled = shuffleArray(state.bingo.items);
    
    shuffled.forEach((item, index) => {
      const cell = document.createElement('button');
      cell.className = 'bingo-cell';
      cell.id = `bingo-cell-${index}`;
      cell.setAttribute('data-id', item.id);
      cell.setAttribute('data-word', item.text);
      cell.innerHTML = `
        <span class="bingo-cell-emoji">${item.emoji}</span>
        <span class="bingo-cell-text">${item.text}</span>
      `;

      // 點選格子
      cell.addEventListener('click', () => {
        if (cell.classList.contains('marked')) {
          cell.classList.remove('marked');
          state.bingo.boardState[index] = false;
        } else {
          // 發音
          speakText(item.text);
          cell.classList.add('marked');
          state.bingo.boardState[index] = true;
          playDrumSound();
        }
        
        checkBingoWinner();
      });

      bingoGrid.appendChild(cell);
    });
  }

  // 檢查賓果線條
  function checkBingoWinner() {
    const s = state.bingo.boardState;
    let lines = 0;

    // 8種連線組合對照表
    const winCombos = [
      [0, 1, 2], [3, 4, 5], [6, 7, 8], // 橫線
      [0, 3, 6], [1, 4, 7], [2, 5, 8], // 直線
      [0, 4, 8], [2, 4, 6]             // 對角線
    ];

    winCombos.forEach(combo => {
      if (s[combo[0]] && s[combo[1]] && s[combo[2]]) {
        lines++;
      }
    });

    bingoLineDisplay.innerText = `目前連線：${lines} 條線`;

    if (lines >= 1) {
      // 賓果獲勝！
      setTimeout(() => {
        playBingoWinSound();
        speakText("Bingo! Excellent job!");
        bingoWinScreen.classList.add('active');
      }, 500);
    }
  }

  // 教師隨機唸出單字出題
  randomPromptBtn.addEventListener('click', () => {
    // 過濾出尚未抽出的單字
    const remaining = state.bingo.items.filter(item => !state.bingo.calledItems.includes(item.id));
    
    if (remaining.length === 0) {
      speakText("All cards are called.");
      alert('💡 所有題目都出完了喔！可以重新洗牌。');
      return;
    }

    // 隨機抽一個
    const randomPick = remaining[Math.floor(Math.random() * remaining.length)];
    state.bingo.calledItems.push(randomPick.id);

    currentPromptText.innerText = randomPick.text;
    repeatVoiceBtn.disabled = false;

    // 播放出題音效與語音
    playTone(880, 'sine', 0.1, 0.3);
    setTimeout(() => {
      speakText(randomPick.text);
    }, 200);
  });

  // 重聽一次按鈕
  repeatVoiceBtn.addEventListener('click', () => {
    const txt = currentPromptText.innerText;
    if (txt !== '---') {
      speakText(txt);
    }
  });

  // 重置按鈕與洗牌按鈕
  document.getElementById('bingo-reset-board-btn').addEventListener('click', () => {
    initBingoBoard();
    playShakerSound();
  });
  document.getElementById('bingo-restart-btn').addEventListener('click', () => {
    initBingoBoard();
  });


  // ==========================================================================
  // 11. 全局重置按鈕與初始化執行
  // ==========================================================================
  document.getElementById('quick-reset-btn').addEventListener('click', () => {
    if (confirm('🔄 確定要清空所有活動的進度與設定，重新開始課程嗎？')) {
      // 1. 停止韻文
      stopRhythm();
      
      // 2. 重置分類大作戰
      const items = Array.from(document.querySelectorAll('.drag-item'));
      items.forEach(item => {
        itemsPool.appendChild(item);
        item.style.borderColor = '';
        item.style.backgroundColor = '';
        item.classList.remove('selected-for-move');
      });
      state.sorting.selectedItem = null;

      // 3. 重置連連看
      state.matching.lines = [];
      state.matching.selectedLeft = null;
      matchNodes.forEach(node => node.classList.remove('matched', 'selected'));
      updateMatchingScore();

      // 4. 重置識別證生成器
      nameInput.value = '';
      badgeValName.innerText = 'Kevin';
      badgeValJob.innerText = 'Clerk';
      badgeValChart.innerText = 'Pie Chart';
      badgeAvatar.innerText = '🏪';
      speechSubtitles.innerText = '"Hello, my name is Kevin. My job is a Clerk. Look at my Pie Chart!"';

      // 5. 重置賓果
      initBingoBoard();

      // 6. 返回首頁
      showScreen('screen-dashboard');
      
      playCorrectSound();
      speakText("Class progress has been reset.");
    }
  });

  // 初始化語音與賓果
  initTTS();
  initBingoBoard();

});
