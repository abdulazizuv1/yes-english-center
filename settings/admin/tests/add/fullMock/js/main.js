// main.js

import { checkAdminAccess, getNextFullMockTestNumber, saveFullMockTest, uploadFile } from './modules/firebase.js';
// IMPORTANT: import utils.js first to set up window.utils before other modules use it
import './modules/utils.js';
import { initListeningUI, collectListeningData } from './modules/listening.js';
import { initReadingUI, collectReadingData } from './modules/reading.js';
import { initWritingUI, collectWritingData } from './modules/writing.js';
import { checkTest, allowSave } from '/pages/mock/engine/validate.js';

let currentStepIndex = 0;
const steps = ['step-info', 'step-listening', 'step-reading', 'step-writing', 'step-review'];
let fullMockDataCache = null;
let testId = '';

document.addEventListener('DOMContentLoaded', async () => {
    try {
        await checkAdminAccess();
        const nextTarget = await getNextFullMockTestNumber();
        testId = `test-${nextTarget}`;
        document.getElementById('testNumberBadge').textContent = `Test ID: ${testId}`;
        // Prefill the title with the number this test is saved under, so a
        // typed-in number can't disagree with the id the links use.
        const titleInput = document.getElementById('testTitle');
        if (titleInput && !titleInput.value.trim()) {
            titleInput.value = `IELTS Full Mock Test ${nextTarget}`;
        }

        // Init modules
        initListeningUI();
        initReadingUI();
        initWritingUI();

        // Setup Navigation
        document.getElementById('nextStepBtn').addEventListener('click', handleNext);
        document.getElementById('prevStepBtn').addEventListener('click', handlePrev);
        document.getElementById('saveTestBtn').addEventListener('click', handleSave);
        document.getElementById('backBtn').addEventListener('click', () => {
            if(confirm("Discard all progress and go back?")) {
                window.location.href = '/pages/dashboard/#/admin';
            }
        });

        // Enforce digits-only PIN input (max 6)
        const pinInput = document.getElementById('testAccessPin');
        if (pinInput) {
            pinInput.addEventListener('input', () => {
                const digits = pinInput.value.replace(/\D/g, '').slice(0, 6);
                if (pinInput.value !== digits) pinInput.value = digits;
            });
        }

    } catch(err) {
        console.error("Initialization Failed", err);
        alert("This page did not load completely. Check the internet connection and reload it before adding a test.");
    }
});

async function handleNext() {
    // Validate current step before moving forward
    try {
        if (currentStepIndex === 0) {
            const title = document.getElementById('testTitle').value.trim();
            if (!title) throw new Error("Test Title is required.");

            const accessPin = (document.getElementById('testAccessPin')?.value || '').trim();
            if (accessPin) {
                if (!/^\d{6}$/.test(accessPin)) {
                    throw new Error("Test Access PIN must be exactly 6 digits.");
                }
            }
        } 
        else if (currentStepIndex === 1) {
            await collectListeningData(); // purely to trigger throw if invalid
        }
        else if (currentStepIndex === 2) {
            await collectReadingData();
        }
        else if (currentStepIndex === 3) {
            await collectWritingData();
        }

        // Move step
        document.querySelector(`.wizard-stepper .step[data-target="${steps[currentStepIndex]}"]`).classList.add('completed');
        currentStepIndex++;
        updateWizardUI();

        // Special handling if reaching Review step
        if (currentStepIndex === steps.length - 1) {
             await generateReviewData();
        }

    } catch(err) {
        alert(err.message);
    }
}

function handlePrev() {
    if (currentStepIndex > 0) {
        document.querySelector(`.wizard-stepper .step[data-target="${steps[currentStepIndex]}"]`).classList.remove('active');
        currentStepIndex--;
        updateWizardUI();
    }
}

function updateWizardUI() {
    // Buttons
    document.getElementById('prevStepBtn').style.visibility = currentStepIndex === 0 ? 'hidden' : 'visible';
    const nextBtn = document.getElementById('nextStepBtn');
    
    if (currentStepIndex === steps.length - 1) {
        nextBtn.style.display = 'none';
        document.getElementById('saveTestBtn').disabled = false;
    } else {
        nextBtn.style.display = 'block';
        document.getElementById('saveTestBtn').disabled = true;
    }

    // Step Icons
    document.querySelectorAll('.wizard-stepper .step').forEach((el, idx) => {
        if(idx === currentStepIndex) el.classList.add('active');
        else if(idx > currentStepIndex) el.classList.remove('active', 'completed');
    });

    // Content Display
    document.querySelectorAll('.wizard-step').forEach(el => el.classList.remove('active-step'));
    document.getElementById(steps[currentStepIndex]).classList.add('active-step');
}

async function generateReviewData() {
    const errorContainer = document.getElementById('validationErrors');
    const errorList = document.getElementById('validationErrorList');
    errorList.innerHTML = '';
    errorContainer.style.display = 'none';
    document.getElementById('saveTestBtn').disabled = true;

    try {
        const title = document.getElementById('testTitle').value.trim();
        const accessPin = (document.getElementById('testAccessPin')?.value || '').trim();
        const listeningData = await collectListeningData();
        const readingData = await collectReadingData();
        const writingData = await collectWritingData();

        // Stamp the shared mock identifiers onto the writing entry
        if (writingData.tasks && writingData.tasks[0]) {
            writingData.tasks[0].testId = testId;
            writingData.tasks[0].title = title;
        }

        const payload = {
            testId: testId,
            title: title,
            ...(accessPin ? { accessPin } : {}),
            totalTime: 150,
            stages: [listeningData, readingData, writingData]
        };
        fullMockDataCache = payload;

        // Populate Review UI
        document.getElementById('reviewTitle').textContent = title;
        document.getElementById('reviewAccessPin').textContent = accessPin || 'None';
        document.getElementById('reviewListeningMode').textContent = listeningData.audioMode === 'single' ? 'Single Master File' : 'Separate Files';
        document.getElementById('reviewListeningSections').textContent = listeningData.sections.length;
        document.getElementById('reviewListeningQuestions').textContent = listeningData.totalQuestions || 0;
        
        document.getElementById('reviewReadingPassages').textContent = readingData.passages.length;
        document.getElementById('reviewReadingQuestions').textContent = readingData.totalQuestions || 0;
        
        const writingTask1 = writingData.tasks?.[0]?.task1;
        const writingTask2 = writingData.tasks?.[0]?.task2;

        document.getElementById('reviewWritingTask1').textContent = writingTask1 ? 'Yes' : 'No';
        document.getElementById('reviewWritingTask2').textContent = writingTask2 ? 'Yes' : 'No';

        document.getElementById('saveTestBtn').disabled = false;
    } catch(err) {
        const li = document.createElement('li');
        li.textContent = err.message;
        errorList.appendChild(li);
        errorContainer.style.display = 'block';
    }
}

async function handleSave() {
    if(!fullMockDataCache) return;
    
    if (!allowSave(checkTest('fullmockTests', fullMockDataCache))) return;
    if(!confirm("Are you sure you want to save this test? Large audio files may take a minute to upload.")) return;

    const overlay = document.getElementById('loadingOverlay');
    const loadingText = document.getElementById('loadingText');
    overlay.style.display = 'flex';

    try {
        // 1. Process Listening Audio Uploads
        const lData = fullMockDataCache.stages[0];
        if (lData.audioMode === 'single' && lData.audioUrl && typeof lData.audioUrl === 'object') {
            loadingText.textContent = "Uploading master listening audio...";
            const ext = lData.audioUrl.file.name.split('.').pop();
            const filePath = `fullmock-audio/${testId}/master.${ext}`;
            lData.audioUrl = await uploadFile(lData.audioUrl.file, filePath);
        } else if (lData.audioMode === 'separate') {
            for (let i = 0; i < lData.sections.length; i++) {
                const s = lData.sections[i];
                if (typeof s.audioUrl === 'object') {
                    loadingText.textContent = `Uploading listening audio part ${i+1}...`;
                    const ext = s.audioUrl.file.name.split('.').pop();
                    const filePath = `fullmock-audio/${testId}/part${i+1}.${ext}`;
                    s.audioUrl = await uploadFile(s.audioUrl.file, filePath);
                }
            }
        }
        // Note: audioMode kept in data for rendering logic

        // 2. Reading - no image uploads needed

        // 3. Process Writing Images Uploads
        const wData = fullMockDataCache.stages[2];
        const writingEntries = [];

        // Top-level tasks (legacy) path
        if (Array.isArray(wData.tasks)) {
            wData.tasks.forEach((entry) => {
                if (entry.task1) writingEntries.push({ parent: entry, key: 'task1', data: entry.task1 });
                if (entry.task2) writingEntries.push({ parent: entry, key: 'task2', data: entry.task2 });
                // support flat task-structure for backwards compatibility
                if (entry.imageUrl && typeof entry.imageUrl === 'object') {
                    writingEntries.push({ parent: entry, key: 'imageUrl', data: entry });
                }
            });
        }
        for (let i = 0; i < writingEntries.length; i++) {
            const { parent, data } = writingEntries[i];
            if (data.imageUrl && typeof data.imageUrl === 'object') {
                loadingText.textContent = `Uploading writing task ${i + 1} image...`;
                const ext = data.imageUrl.file.name.split('.').pop();
                const filePath = `fullmock-images/${testId}/writing-task${i + 1}.${ext}`;
                const downloadUrl = await uploadFile(data.imageUrl.file, filePath);
                data.imageUrl = downloadUrl;
            } else if (data.imageUrl) {
                // if imageUrl is already a URL string, leave it
                if (typeof data.imageUrl !== 'string') {
                    delete data.imageUrl;
                }
            }
        }

        // 4. Save to Firestore
        loadingText.textContent = "Finalizing and saving to database...";
        await saveFullMockTest(fullMockDataCache, testId);

        alert("Full Mock Test saved successfully!");
        window.location.href = '/pages/dashboard/#/admin';

    } catch(err) {
        console.error("Save Error:", err);
        alert("Failed to save test. See console for details: " + err.message);
        overlay.style.display = 'none';
    }
}
