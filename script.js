document.addEventListener("DOMContentLoaded", async () => {
  const uploadInput = document.getElementById("upload");
  const bgUpload = document.getElementById("bg-upload");
  const removeBtn = document.getElementById("remove-bg");
  const replaceBtn = document.getElementById("replace-bg");
  const blurBtn = document.getElementById("blur-bg");
  const resetBtn = document.getElementById("reset");
  const downloadBtn = document.getElementById("download");
  const refineBtn = document.getElementById("refine-edges");
  const featherBtn = document.getElementById("feather-mask");
  const brushBtn = document.getElementById("brush-tool");
  const eraserBtn = document.getElementById("eraser-tool");
  const undoBtn = document.getElementById("undo");
  const redoBtn = document.getElementById("redo");
  const clearHistoryBtn = document.getElementById("clear-history");

  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");
  const placeholderText = document.getElementById("placeholderText");

  // Sliders and flip
  const brightnessSlider = document.getElementById("brightness");
  const brushSizeSlider = document.getElementById("brush-size");
  const brushColorPicker = document.getElementById("brush-color");
  const contrastSlider = document.getElementById("contrast");
  const saturationSlider = document.getElementById("saturation");
  const rotationSlider = document.getElementById("rotation");
  const flipHBtn = document.getElementById("flip-h");
  const flipVBtn = document.getElementById("flip-v");

  let session = null;
  let originalImg = null;
  let uploadedImgData = null; // store original pixels
  let processedImgData = null; // after background removal
  let bgImg = null;
  let bgImageLoaded = false;

  let scaleX = 1;
  let scaleY = 1;

  // -------------------- History --------------------
  let history = [];
  let historyIndex = -1;
  const historyList = document.getElementById("historyList"); // already in HTML

  const MAX_HISTORY = 50;

  function updateHistoryPanel() {
    historyList.innerHTML = "";
    history.forEach((dataURL, index) => {
      const thumb = document.createElement("img");
      thumb.src = dataURL;
      thumb.style.width = "50px";
      thumb.style.height = "50px";
      thumb.style.margin = "2px";
      thumb.style.border =
        index === historyIndex ? "2px solid blue" : "1px solid gray";
      thumb.addEventListener("click", () => {
        historyIndex = index;
        const img = new Image();
        img.src = dataURL;
        img.onload = () => {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        };
        toggleUndoRedo();
      });
      historyList.appendChild(thumb);
    });

    // ✅ Show/hide the "Clear History" button
    clearHistoryBtn.style.display =
      history.length > 0 ? "inline-block" : "none";
  }

  function saveHistory() {
    if (!canvas) return;
    if (historyIndex < history.length - 1)
      history = history.slice(0, historyIndex + 1);

    history.push(canvas.toDataURL());
    historyIndex++;
    if (history.length > MAX_HISTORY) {
      history.shift();
      historyIndex--;
    }

    updateHistoryPanel();
    toggleUndoRedo(); // <--- add this
  }

  clearHistoryBtn.addEventListener("click", () => {
    history = [];
    historyIndex = -1;
    historyList.innerHTML = "";
    clearHistoryBtn.style.display = "none";
    toggleUndoRedo();
  });

  function undo() {
    if (historyIndex > 0) {
      historyIndex--;
      const img = new Image();
      img.src = history[historyIndex];
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        processedImgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        toggleUndoRedo(); // <--- add this
      };
    }
  }

  function redo() {
    if (historyIndex < history.length - 1) {
      historyIndex++;
      const img = new Image();
      img.src = history[historyIndex];
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        processedImgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        toggleUndoRedo(); // <--- add this
      };
    }
  }

  function toggleUndoRedo() {
    undoBtn.disabled = historyIndex <= 0;
    redoBtn.disabled = historyIndex >= history.length - 1;
  }

  undoBtn.addEventListener("click", () => {
    undo();
  });

  redoBtn.addEventListener("click", () => {
    redo();
  });

  let redrawTimeout;
  function redrawCanvasThrottled() {
    if (redrawTimeout) clearTimeout(redrawTimeout);
    redrawTimeout = setTimeout(redrawCanvas, 16); // ~60fps
  }
  [brightnessSlider, contrastSlider, saturationSlider, rotationSlider].forEach(
    (slider) => {
      slider.addEventListener("input", redrawCanvasThrottled);
      slider.addEventListener("change", saveHistory);
    }
  );

  // Cursor preview
  const cursorPreview = document.createElement("div");
  cursorPreview.style.position = "absolute";
  cursorPreview.style.border = "2px solid red";
  cursorPreview.style.borderRadius = "50%";
  cursorPreview.style.pointerEvents = "none";
  cursorPreview.style.display = "none";
  document.body.appendChild(cursorPreview);

  const toggleButtons = (disableAll = false) => {
    const hasImage = !!originalImg;
    const hasProcessed = !!processedImgData;
    const hasBg = !!bgImageLoaded;

    removeBtn.disabled = disableAll || !hasImage;
    replaceBtn.disabled = disableAll || !bgImageLoaded;
    blurBtn.disabled = disableAll || !hasImage;
    resetBtn.disabled = disableAll || !hasImage;
    downloadBtn.disabled = disableAll || !hasImage;
    bgUpload.disabled = disableAll || !hasImage;
    flipHBtn.disabled = disableAll || !hasImage;
    flipVBtn.disabled = disableAll || !hasImage;
    refineBtn.disabled = disableAll || !hasImage;
    featherBtn.disabled = disableAll || !hasImage;
    brushBtn.disabled = disableAll || !hasImage;
    eraserBtn.disabled = disableAll || !hasImage;
    undoBtn.disabled = disableAll || historyIndex <= 0;
    redoBtn.disabled = disableAll || historyIndex >= history.length - 1;
  };

  toggleButtons(true);

  // Redraw
  function redrawCanvas() {
    if (!originalImg) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();

    ctx.filter = `brightness(${brightnessSlider.value}%) contrast(${contrastSlider.value}%) saturate(${saturationSlider.value}%)`;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate((rotationSlider.value * Math.PI) / 180);
    ctx.scale(scaleX, scaleY);

    if (bgImageLoaded && bgImg) {
      ctx.drawImage(
        bgImg,
        -canvas.width / 2,
        -canvas.height / 2,
        canvas.width,
        canvas.height
      );
    }

    if (window.blurredBgCanvas) {
      ctx.drawImage(
        window.blurredBgCanvas,
        -canvas.width / 2,
        -canvas.height / 2
      );
    }

    if (processedImgData) {
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = canvas.width;
      tempCanvas.height = canvas.height;
      tempCanvas.getContext("2d").putImageData(processedImgData, 0, 0);
      ctx.drawImage(tempCanvas, -canvas.width / 2, -canvas.height / 2);
    } else {
      ctx.drawImage(
        originalImg,
        -originalImg.width / 2,
        -originalImg.height / 2
      );
    }

    ctx.restore();
  }

  // Flip
  flipHBtn.addEventListener("click", () => {
    scaleX *= -1;
    redrawCanvas();
  });
  flipVBtn.addEventListener("click", () => {
    scaleY *= -1;
    redrawCanvas();
  });

  //spinner logic

  async function runWithSpinner(callback) {
    const spinner = document.getElementById("spinner");
    spinner.style.display = "block";
    await new Promise((r) => requestAnimationFrame(r)); // let browser render spinner
    await new Promise((r) => setTimeout(r, 50)); // optional 50ms delay

    try {
      await callback();
    } finally {
      spinner.style.display = "none";
    }
  }

  async function performBackgroundRemoval() {
    if (!originalImg) {
      alert("Please upload a foreground image first!");
      return null;
    }

    // Convert HTMLImageElement → Blob
    const response = await fetch(originalImg.src);
    const blob = await response.blob();

    // Call imgly’s remover
    const resultBlob = await window.removeBackground(blob);

    // Convert back to ImageData
    const resultImg = new Image();
    resultImg.src = URL.createObjectURL(resultBlob);

    await new Promise((res) => (resultImg.onload = res));

    // Draw onto canvas and return ImageData
    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = resultImg.width;
    tempCanvas.height = resultImg.height;
    const tctx = tempCanvas.getContext("2d");
    tctx.drawImage(resultImg, 0, 0);

    return tctx.getImageData(0, 0, tempCanvas.width, tempCanvas.height);
  }

  // Upload Foreground
  uploadInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;

    runWithSpinner(async () => {
      processedImgData = null;
      bgImg = null;
      bgImageLoaded = false;
      bgUpload.value = "";
      scaleX = 1;
      scaleY = 1;
      rotationSlider.value = 0;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      originalImg = new Image();
      originalImg.src = URL.createObjectURL(file);
      await new Promise((res) => (originalImg.onload = res));

      canvas.width = originalImg.width;
      canvas.height = originalImg.height;
      ctx.drawImage(originalImg, 0, 0);
      uploadedImgData = ctx.getImageData(0, 0, canvas.width, canvas.height);

      drawCanvas.width = canvas.width;
      drawCanvas.height = canvas.height;
      drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
      placeholderText.style.display = "none";
      toggleButtons(false);

      saveHistory();
    });
  });

  // Upload BG
  bgUpload.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (!file) return;

    runWithSpinner(async () => {
      bgImg = new Image();
      bgImg.src = URL.createObjectURL(file);
      await new Promise((res) => (bgImg.onload = res));
      bgImageLoaded = true;

      // ✅ Call toggleButtons to update the state
      toggleButtons(false);
    });
  });

  // Remove BG
  removeBtn.addEventListener("click", () =>
    runWithSpinner(async () => {
      processedImgData = await performBackgroundRemoval();
      if (processedImgData) ctx.putImageData(processedImgData, 0, 0);
      drawCanvas.width = canvas.width;
      drawCanvas.height = canvas.height;
      drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
      saveHistory();
    })
  );

  replaceBtn.addEventListener("click", () =>
    runWithSpinner(async () => {
      if (!processedImgData) {
        processedImgData = await performBackgroundRemoval();
        if (!processedImgData) return;
      }
      if (!bgImageLoaded) return alert("Upload background first!");

      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bgImg, 0, 0, canvas.width, canvas.height);

      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = canvas.width;
      tempCanvas.height = canvas.height;
      tempCanvas.getContext("2d").putImageData(processedImgData, 0, 0);
      ctx.drawImage(tempCanvas, 0, 0);
      // ✅ reset overlay
      drawCanvas.width = canvas.width;
      drawCanvas.height = canvas.height;
      drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);

      saveHistory();
    })
  );

  // Blur BG
  blurBtn.addEventListener("click", () =>
    runWithSpinner(async () => {
      if (!originalImg) return alert("Upload foreground image first!");
      if (!processedImgData)
        processedImgData = await performBackgroundRemoval();
      if (!processedImgData) return;

      const width = canvas.width;
      const height = canvas.height;
      const blurredBgCanvas = document.createElement("canvas");
      blurredBgCanvas.width = width;
      blurredBgCanvas.height = height;
      const blurredBgCtx = blurredBgCanvas.getContext("2d");

      if (bgImageLoaded) blurredBgCtx.drawImage(bgImg, 0, 0, width, height);
      else blurredBgCtx.drawImage(originalImg, 0, 0, width, height);

      blurredBgCtx.filter = "blur(15px)";
      const tmpCanvas = document.createElement("canvas");
      tmpCanvas.width = width;
      tmpCanvas.height = height;
      tmpCanvas.getContext("2d").drawImage(blurredBgCanvas, 0, 0);
      blurredBgCtx.filter = "blur(15px)";
      blurredBgCtx.drawImage(tmpCanvas, 0, 0);

      const sharpFgCanvas = document.createElement("canvas");
      sharpFgCanvas.width = width;
      sharpFgCanvas.height = height;
      sharpFgCanvas.getContext("2d").putImageData(processedImgData, 0, 0);

      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(blurredBgCanvas, 0, 0);
      ctx.drawImage(sharpFgCanvas, 0, 0);
      window.blurredBgCanvas = blurredBgCanvas;
    })
  );

  // Reset
  resetBtn.addEventListener("click", () => {
    if (!originalImg || !uploadedImgData) return;
    brightnessSlider.value = 100;
    contrastSlider.value = 100;
    saturationSlider.value = 100;
    rotationSlider.value = 0;
    scaleX = 1;
    scaleY = 1;

    processedImgData = null; // reset processed data
    window.blurredBgCanvas = null; // clear blurred background

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.putImageData(uploadedImgData, 0, 0);

    // ✅ reset overlay
    drawCanvas.width = canvas.width;
    drawCanvas.height = canvas.height;
    drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);

    toggleButtons(false);
  });

  // Download
  downloadBtn.addEventListener("click", () => {
    if (!originalImg) return alert("No image loaded.");
    canvas.toBlob((blob) => {
      if (blob) {
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.download = "edited-image.png";
        link.href = url;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      }
    });
  });

  // Refine Edges
  refineBtn.addEventListener("click", () =>
    runWithSpinner(async () => {
      if (!processedImgData) return alert("Remove background first!");
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = processedImgData.width;
      tempCanvas.height = processedImgData.height;
      const tctx = tempCanvas.getContext("2d");
      tctx.putImageData(processedImgData, 0, 0);

      tctx.filter = "blur(2px)";
      tctx.drawImage(tempCanvas, 0, 0);

      processedImgData = tctx.getImageData(
        0,
        0,
        tempCanvas.width,
        tempCanvas.height
      );
      ctx.putImageData(processedImgData, 0, 0);

      saveHistory();
    })
  );

  // Feather Mask
  featherBtn.addEventListener("click", () =>
    runWithSpinner(async () => {
      if (!processedImgData) return;
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = processedImgData.width;
      tempCanvas.height = processedImgData.height;
      tempCanvas.getContext("2d").putImageData(processedImgData, 0, 0);

      const blurredCanvas = document.createElement("canvas");
      blurredCanvas.width = tempCanvas.width;
      blurredCanvas.height = tempCanvas.height;
      const bctx = blurredCanvas.getContext("2d");
      bctx.filter = "blur(5px)";
      bctx.drawImage(tempCanvas, 0, 0);

      processedImgData = bctx.getImageData(
        0,
        0,
        blurredCanvas.width,
        blurredCanvas.height
      );
      ctx.putImageData(processedImgData, 0, 0);

      saveHistory();
    })
  );

  // Brush & Eraser
  // -------------------- Brush & Eraser --------------------

  brushSizeSlider.addEventListener("input", () => {
    brushSize = parseInt(brushSizeSlider.value, 10);
  });

  let brushColor = brushColorPicker.value;
  brushColorPicker.addEventListener("input", () => {
    brushColor = brushColorPicker.value;
  });

  const drawCanvas = document.createElement("canvas");
  const drawCtx = drawCanvas.getContext("2d");

  drawCanvas.width = canvas.width;
  drawCanvas.height = canvas.height;

  let drawing = false;
  let currentTool = null;
  let brushSize = 20;

  function startDraw(e) {
    if (!currentTool) return;
    if (!processedImgData && !uploadedImgData) return;
    drawing = true;
    draw(e);
  }

  function stopDraw() {
    if (!drawing) return;
    drawing = false;

    const tempCanvas = document.createElement("canvas");
    tempCanvas.width = canvas.width;
    tempCanvas.height = canvas.height;
    const tctx = tempCanvas.getContext("2d");

    // base layer
    if (processedImgData) {
      tctx.putImageData(processedImgData, 0, 0);
    } else {
      tctx.putImageData(uploadedImgData, 0, 0);
    }

    if (currentTool === "brush") {
      // just add strokes
      tctx.drawImage(drawCanvas, 0, 0);
    } else if (currentTool === "eraser") {
      // erase using strokes as mask
      tctx.globalCompositeOperation = "destination-out";
      tctx.drawImage(drawCanvas, 0, 0);
      tctx.globalCompositeOperation = "source-over";
    }

    // save updated image
    processedImgData = tctx.getImageData(0, 0, canvas.width, canvas.height);

    // clear overlay strokes
    drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);

    saveHistory();
  }

  function draw(e) {
    if (!drawing) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    drawCtx.beginPath();
    drawCtx.arc(x, y, brushSize, 0, Math.PI * 2);

    if (currentTool === "brush") {
      drawCtx.globalCompositeOperation = "source-over";
      drawCtx.fillStyle = brushColor; // use selected color
      drawCtx.fill();
    } else if (currentTool === "eraser") {
      drawCtx.globalCompositeOperation = "source-over";
      drawCtx.fillStyle = "white"; // eraser stays white
      drawCtx.fill();
    }

    // live preview
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (processedImgData) {
      const tempCanvas = document.createElement("canvas");
      tempCanvas.width = canvas.width;
      tempCanvas.height = canvas.height;
      tempCanvas.getContext("2d").putImageData(processedImgData, 0, 0);
      ctx.drawImage(tempCanvas, 0, 0);
    } else if (uploadedImgData) {
      ctx.putImageData(uploadedImgData, 0, 0);
    }

    ctx.drawImage(drawCanvas, 0, 0);
  }

  // events
  canvas.addEventListener("mousedown", startDraw);
  canvas.addEventListener("mouseup", stopDraw);
  canvas.addEventListener("mouseout", stopDraw);
  canvas.addEventListener("mousemove", (e) => {
    draw(e);
    if (currentTool) {
      cursorPreview.style.display = "block";
      cursorPreview.style.width = brushSize * 2 + "px";
      cursorPreview.style.height = brushSize * 2 + "px";
      cursorPreview.style.left = e.pageX - brushSize + "px";
      cursorPreview.style.top = e.pageY - brushSize + "px";
      cursorPreview.style.border =
        currentTool === "brush" ? `2px solid ${brushColor}` : "2px solid red";
    } else {
      cursorPreview.style.display = "none";
    }
  });

  // tool buttons
  brushBtn.addEventListener("click", () => {
    currentTool = "brush";
    canvas.classList.add("canvas-brush");
    canvas.classList.remove("canvas-eraser");
  });

  eraserBtn.addEventListener("click", () => {
    currentTool = "eraser";
    canvas.classList.add("canvas-eraser");
    canvas.classList.remove("canvas-brush");
  });

  toggleUndoRedo();
});
