// Collects input audio in blocks of 1024 samples (about 21 ms) and sends them to the page.
// channel: 'mix' averages all input channels; 0 or 1 picks one (e.g. TP-7 left or right).
class TimbraCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 1024;
    this.buf = new Float32Array(this.size);
    this.fill = 0;
    this.channel = 'mix';
    this.port.onmessage = (e) => {
      if (e.data && 'channel' in e.data) this.channel = e.data.channel;
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const frames = input[0].length;
    for (let i = 0; i < frames; i++) {
      let v;
      if (this.channel === 'mix' || input.length === 1) {
        v = 0;
        for (let c = 0; c < input.length; c++) v += input[c][i];
        v /= input.length;
      } else {
        const c = Math.min(this.channel, input.length - 1);
        v = input[c][i];
      }
      this.buf[this.fill++] = v;
      if (this.fill === this.size) {
        this.port.postMessage(this.buf, [this.buf.buffer]);
        this.buf = new Float32Array(this.size);
        this.fill = 0;
      }
    }
    return true;
  }
}

registerProcessor('timbra-capture', TimbraCapture);
