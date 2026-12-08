const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const localPlaceholder = document.getElementById('localPlaceholder');
const remotePlaceholder = document.getElementById('remotePlaceholder');
const statusText = document.getElementById('statusText');
const callStatus = document.getElementById('callStatus');
const notice = document.getElementById('permissionNotice');
const startCallButton = document.getElementById('startCallButton');
const joinCallButton = document.getElementById('joinCallButton');
const connectButton = document.getElementById('connectButton');
const endCallButton = document.getElementById('endCallButton');
const offerCode = document.getElementById('offerCode');
const answerCode = document.getElementById('answerCode');
const joinCode = document.getElementById('joinCode');
const joinAnswerCode = document.getElementById('joinAnswerCode');
const micButton = document.getElementById('micButton');
const cameraButton = document.getElementById('cameraButton');
const chatForm = document.getElementById('chatForm');
const chatInput = document.getElementById('chatInput');
const sendButton = document.getElementById('sendButton');
const messages = document.getElementById('messages');
const chatEmpty = document.getElementById('chatEmpty');
const chatStatus = document.getElementById('chatStatus');

let localStream = null;
let peerConnection = null;
let chatChannel = null;
let callStarted = false;

const rtcConfig = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
};

function setStatus(message, state = '') {
  statusText.textContent = message;
  callStatus.className = `call-status${state ? ` ${state}` : ''}`;
}

function setNotice(message, isError = false) {
  notice.textContent = message;
  notice.classList.toggle('error', isError);
}

function setChatEnabled(enabled) {
  chatInput.disabled = !enabled;
  sendButton.disabled = !enabled;
  chatInput.placeholder = enabled ? 'Write a message…' : 'Connect to start chatting';
  chatStatus.textContent = enabled ? 'ONLINE' : 'OFFLINE';
  chatStatus.classList.toggle('online', enabled);
}

function setMediaControlsEnabled(enabled) {
  micButton.disabled = !enabled;
  cameraButton.disabled = !enabled;
  endCallButton.disabled = !enabled;
}

async function getLocalMedia() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Camera access requires a supported browser and a secure connection (HTTPS or localhost).');
  }
  if (!localStream) {
    localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    localVideo.srcObject = localStream;
    localVideo.classList.add('active');
    localPlaceholder.classList.add('hidden');
    setMediaControlsEnabled(true);
  }
  return localStream;
}

function attachPeerHandlers(pc) {
  pc.ontrack = (event) => {
    const stream = event.streams && event.streams[0];
    if (stream) {
      remoteVideo.srcObject = stream;
      remoteVideo.classList.add('active');
      remotePlaceholder.classList.add('hidden');
    }
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'connected') {
      setStatus('Connected with your guest', 'connected');
      setNotice('You’re connected. Your camera and microphone are live.');
    } else if (pc.connectionState === 'connecting') {
      setStatus('Connecting…', 'connecting');
    } else if (pc.connectionState === 'disconnected') {
      setStatus('Connection interrupted', 'error');
      setNotice('The connection was interrupted. You can try waiting briefly or end the call.', true);
    } else if (pc.connectionState === 'failed') {
      setStatus('Could not connect', 'error');
      setNotice('The peer connection failed. Check both networks and exchange fresh invite codes.', true);
    }
  };

  pc.ondatachannel = (event) => configureChatChannel(event.channel);
}

function configureChatChannel(channel) {
  chatChannel = channel;
  chatChannel.onopen = () => setChatEnabled(true);
  chatChannel.onclose = () => setChatEnabled(false);
  chatChannel.onerror = () => setNotice('The chat connection encountered an issue.', true);
  if (chatChannel.readyState === 'open') setChatEnabled(true);
}

function createPeerConnection() {
  peerConnection = new RTCPeerConnection(rtcConfig);
  attachPeerHandlers(peerConnection);
  if (localStream) {
    localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream));
  }
  return peerConnection;
}

function waitForIceGathering(pc) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timeout = window.setTimeout(resolve, 12000);
    pc.addEventListener('icegatheringstatechange', function onGatheringChange() {
      if (pc.iceGatheringState === 'complete') {
        window.clearTimeout(timeout);
        pc.removeEventListener('icegatheringstatechange', onGatheringChange);
        resolve();
      }
    });
  });
}

function descriptionToCode(description) {
  return JSON.stringify({ type: description.type, sdp: description.sdp });
}

function parseCode(value, expectedType) {
  let description;
  try {
    description = JSON.parse(value.trim());
  } catch {
    throw new Error('That code is not valid JSON. Copy the complete code and try again.');
  }
  if (!description || description.type !== expectedType || typeof description.sdp !== 'string') {
    throw new Error(`This doesn't look like a valid ${expectedType} code.`);
  }
  return description;
}

async function startCall() {
  startCallButton.disabled = true;
  try {
    setNotice('Requesting camera and microphone access…');
    await getLocalMedia();
    const pc = createPeerConnection();
    configureChatChannel(pc.createDataChannel('chat'));
    setStatus('Creating invite code…', 'connecting');
    setNotice('Preparing your invite code. Keep this page open while your guest joins.');
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitForIceGathering(pc);
    offerCode.value = descriptionToCode(pc.localDescription);
    document.getElementById('copyOfferButton').disabled = false;
    connectButton.disabled = false;
    callStarted = true;
    setStatus('Invite ready — waiting for guest', 'connecting');
    setNotice('Send your invite code to your guest. When they reply with an answer code, paste it below.');
  } catch (error) {
    setStatus('Ready when you are');
    setNotice(error.message || 'Could not start the call. Check camera and microphone permissions.', true);
    startCallButton.disabled = false;
  }
}

async function joinCall() {
  joinCallButton.disabled = true;
  try {
    const offer = parseCode(joinCode.value, 'offer');
    setNotice('Requesting camera and microphone access…');
    await getLocalMedia();
    const pc = createPeerConnection();
    await pc.setRemoteDescription(offer);
    setStatus('Creating answer code…', 'connecting');
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitForIceGathering(pc);
    joinAnswerCode.value = descriptionToCode(pc.localDescription);
    document.getElementById('copyAnswerButton').disabled = false;
    callStarted = true;
    setNotice('Send your answer code to the caller. Your connection will finish when they add it.');
    setStatus('Answer ready — waiting for caller', 'connecting');
  } catch (error) {
    setNotice(error.message || 'Could not join the call.', true);
    joinCallButton.disabled = false;
  }
}

async function connectGuest() {
  try {
    if (!peerConnection) throw new Error('Start a call first to create an invite code.');
    const answer = parseCode(answerCode.value, 'answer');
    await peerConnection.setRemoteDescription(answer);
    setStatus('Connecting…', 'connecting');
    setNotice('Answer received. Connecting to your guest…');
    connectButton.disabled = true;
  } catch (error) {
    setNotice(error.message || 'Could not connect. Check the answer code and try again.', true);
  }
}

function endCall() {
  if (peerConnection) {
    peerConnection.ontrack = null;
    peerConnection.ondatachannel = null;
    peerConnection.close();
    peerConnection = null;
  }
  if (chatChannel) {
    chatChannel.onopen = null;
    chatChannel.onclose = null;
    chatChannel.close();
    chatChannel = null;
  }
  if (localStream) {
    localStream.getTracks().forEach((track) => track.stop());
    localStream = null;
  }
  localVideo.srcObject = null;
  remoteVideo.srcObject = null;
  localVideo.classList.remove('active');
  remoteVideo.classList.remove('active');
  localPlaceholder.classList.remove('hidden');
  remotePlaceholder.classList.remove('hidden');
  setMediaControlsEnabled(false);
  setChatEnabled(false);
  micButton.classList.remove('is-off');
  cameraButton.classList.remove('is-off');
  document.getElementById('micLabel').textContent = 'Mute';
  document.getElementById('cameraLabel').textContent = 'Camera';
  document.getElementById('micIcon').textContent = '♫';
  offerCode.value = '';
  answerCode.value = '';
  joinCode.value = '';
  joinAnswerCode.value = '';
  document.getElementById('copyOfferButton').disabled = true;
  document.getElementById('copyAnswerButton').disabled = true;
  connectButton.disabled = true;
  startCallButton.disabled = false;
  joinCallButton.disabled = false;
  callStarted = false;
  setStatus('Ready when you are');
  setNotice('Your browser will ask for camera and microphone access when you start or join.');
}

function addMessage(text, mine) {
  chatEmpty.hidden = true;
  const bubble = document.createElement('div');
  bubble.className = `message${mine ? ' mine' : ''}`;
  bubble.append(document.createTextNode(text));
  const time = document.createElement('span');
  time.className = 'message-time';
  time.textContent = new Intl.DateTimeFormat([], { hour: 'numeric', minute: '2-digit' }).format(new Date());
  bubble.append(time);
  messages.append(bubble);
  messages.scrollTop = messages.scrollHeight;
}

startCallButton.addEventListener('click', startCall);
joinCallButton.addEventListener('click', joinCall);
connectButton.addEventListener('click', connectGuest);
endCallButton.addEventListener('click', endCall);

micButton.addEventListener('click', () => {
  const track = localStream && localStream.getAudioTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  micButton.classList.toggle('is-off', !track.enabled);
  document.getElementById('micLabel').textContent = track.enabled ? 'Mute' : 'Unmute';
  document.getElementById('micIcon').textContent = track.enabled ? '♫' : '×';
  micButton.setAttribute('aria-label', track.enabled ? 'Mute microphone' : 'Unmute microphone');
});

cameraButton.addEventListener('click', () => {
  const track = localStream && localStream.getVideoTracks()[0];
  if (!track) return;
  track.enabled = !track.enabled;
  cameraButton.classList.toggle('is-off', !track.enabled);
  document.getElementById('cameraLabel').textContent = track.enabled ? 'Camera' : 'Camera off';
  cameraButton.setAttribute('aria-label', track.enabled ? 'Turn camera off' : 'Turn camera on');
});

chatForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const text = chatInput.value.trim();
  if (!text || !chatChannel || chatChannel.readyState !== 'open') return;
  chatChannel.send(text);
  addMessage(text, true);
  chatInput.value = '';
});

// The receiving side gets this data channel through the peer connection event.
const originalAttachPeerHandlers = attachPeerHandlers;
attachPeerHandlers = function (pc) {
  originalAttachPeerHandlers(pc);
  pc.addEventListener('datachannel', (event) => {
    configureChatChannel(event.channel);
    event.channel.onmessage = (messageEvent) => addMessage(String(messageEvent.data), false);
  });
};

// Keep message reception enabled for a channel created by the caller too.
const originalConfigureChatChannel = configureChatChannel;
configureChatChannel = function (channel) {
  originalConfigureChatChannel(channel);
  channel.onmessage = (event) => addMessage(String(event.data), false);
};

document.getElementById('copyOfferButton').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(offerCode.value); setNotice('Invite code copied. Send it to your guest privately.'); }
  catch { offerCode.focus(); offerCode.select(); setNotice('Select and copy the invite code to share it.'); }
});
document.getElementById('copyAnswerButton').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(joinAnswerCode.value); setNotice('Answer code copied. Send it to the caller privately.'); }
  catch { joinAnswerCode.focus(); joinAnswerCode.select(); setNotice('Select and copy the answer code to share it.'); }
});
