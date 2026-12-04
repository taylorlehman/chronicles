import Foundation

/// Native iOS procedural SFX synthesizer matching Web `sfxSynth.ts` recipes.
/// Renders `SfxOp` (`tone` and `noise`) descriptors directly into a 24 kHz mono
/// 16-bit PCM WAV buffer in memory (< 1 ms) so `EldermereAudioEngine` can play
/// game SFX through the exact same `.playback` + `[.mixWithOthers]` `AVAudioSession`
/// as music and Alderwick narration.
public enum EldermereSfxSynth {
    public static let sampleRate: Double = 24_000
    public static let maxOps: Int = 48
    public static let maxTotalDurationSec: Double = 3.5
    public static let masterGain: Float = 0.62

    private enum FilterKind {
        case lowpass
        case highpass
        case bandpass

        init?(raw: String?) {
            switch raw {
            case "lowpass":
                self = .lowpass
            case "highpass":
                self = .highpass
            case "bandpass":
                self = .bandpass
            default:
                return nil
            }
        }
    }

    private enum OscKind {
        case sine
        case triangle
        case sawtooth
        case square

        init(raw: String?) {
            switch raw {
            case "sine":
                self = .sine
            case "sawtooth":
                self = .sawtooth
            case "square":
                self = .square
            default:
                self = .triangle
            }
        }
    }

    private struct BiquadFilter {
        var b0: Double = 1
        var b1: Double = 0
        var b2: Double = 0
        var a1: Double = 0
        var a2: Double = 0
        var z1: Double = 0
        var z2: Double = 0

        mutating func configure(kind: FilterKind, freq: Double, q: Double, sampleRate: Double) {
            let clampedFreq = min(max(freq, 20.0), sampleRate * 0.45)
            let clampedQ = min(max(q, 0.1), 20.0)
            let w0 = 2.0 * Double.pi * clampedFreq / sampleRate
            let cosW = cos(w0)
            let sinW = sin(w0)
            let alpha = sinW / (2.0 * clampedQ)
            let a0 = 1.0 + alpha

            let nb0: Double
            let nb1: Double
            let nb2: Double
            switch kind {
            case .lowpass:
                nb0 = (1.0 - cosW) * 0.5
                nb1 = 1.0 - cosW
                nb2 = nb0
            case .highpass:
                nb0 = (1.0 + cosW) * 0.5
                nb1 = -(1.0 + cosW)
                nb2 = nb0
            case .bandpass:
                nb0 = alpha
                nb1 = 0.0
                nb2 = -alpha
            }

            b0 = nb0 / a0
            b1 = nb1 / a0
            b2 = nb2 / a0
            a1 = (-2.0 * cosW) / a0
            a2 = (1.0 - alpha) / a0
        }

        mutating func process(_ x: Double) -> Double {
            let y = b0 * x + z1
            z1 = b1 * x - a1 * y + z2
            z2 = b2 * x - a2 * y
            return y
        }
    }

    public static func renderWavData(from rawOps: [[String: Any]]) -> Data? {
        guard !rawOps.isEmpty else {
            return nil
        }

        let boundedOps = rawOps.prefix(maxOps)
        var maxEndSec: Double = 0
        var parsedAny = false

        for op in boundedOps {
            guard let kind = op["kind"] as? String, kind == "tone" || kind == "noise" else {
                continue
            }
            let startOffset = min(max(doubleValue(op["startOffset"]) ?? 0, 0), 3.0)
            let duration = min(max(doubleValue(op["duration"]) ?? 0.08, 0.005), 3.0)
            maxEndSec = max(maxEndSec, startOffset + duration)
            parsedAny = true
        }

        guard parsedAny, maxEndSec > 0 else {
            return nil
        }

        let totalSec = min(maxTotalDurationSec, maxEndSec + 0.03)
        let totalSamples = max(1, Int((totalSec * sampleRate).rounded()))
        var mixBuffer = [Float](repeating: 0, count: totalSamples)
        var rngState: UInt64 = 0x9E37_79B9_7F4A_7C15

        for op in boundedOps {
            guard let kind = op["kind"] as? String else {
                continue
            }
            let startOffset = min(max(doubleValue(op["startOffset"]) ?? 0, 0), 3.0)
            let duration = min(max(doubleValue(op["duration"]) ?? 0.08, 0.005), 3.0)
            let gainPeak = Float(min(max(doubleValue(op["gainPeak"]) ?? 0.15, 0), 2.0))
            let attack = min(max(doubleValue(op["attack"]) ?? 0.006, 0.0005), duration)
            guard gainPeak > 0 else { continue }

            let startSample = Int((startOffset * sampleRate).rounded())
            let lenSamples = Int((duration * sampleRate).rounded())
            guard startSample < totalSamples, lenSamples > 0 else { continue }
            let endSample = min(totalSamples, startSample + lenSamples)
            let actualLen = endSample - startSample

            if kind == "tone" {
                let oscKind = OscKind(raw: op["type"] as? String)
                let f0 = min(max(doubleValue(op["freqStart"]) ?? 440, 20), 11_500)
                let f1 = min(max(doubleValue(op["freqEnd"]) ?? f0, 20), 11_500)
                let freqRatio = f1 / f0

                var filter: BiquadFilter?
                if let fKind = FilterKind(raw: op["filterType"] as? String) {
                    let fFreq = doubleValue(op["filterFreq"]) ?? 1800
                    let fQ = doubleValue(op["filterQ"]) ?? 1.0
                    var bq = BiquadFilter()
                    bq.configure(kind: fKind, freq: fFreq, q: fQ, sampleRate: sampleRate)
                    filter = bq
                }

                var phase: Double = 0
                let envFloor: Double = 0.0001
                let peakDouble = max(Double(gainPeak), 0.0002)
                let decaySpan = max(0.0005, duration - attack)

                for i in 0..<actualLen {
                    let t = Double(i) / sampleRate
                    let frac = min(1.0, t / duration)
                    let freq = abs(freqRatio - 1.0) < 0.0001 ? f0 : f0 * pow(freqRatio, frac)
                    phase += freq / sampleRate
                    phase -= floor(phase)

                    var sample: Double
                    switch oscKind {
                    case .sine:
                        sample = sin(2.0 * Double.pi * phase)
                    case .triangle:
                        if phase < 0.25 {
                            sample = 4.0 * phase
                        } else if phase < 0.75 {
                            sample = 2.0 - 4.0 * phase
                        } else {
                            sample = 4.0 * phase - 4.0
                        }
                    case .sawtooth:
                        sample = 2.0 * phase - 1.0
                    case .square:
                        sample = phase < 0.5 ? 1.0 : -1.0
                    }

                    if var bq = filter {
                        sample = bq.process(sample)
                        filter = bq
                    }

                    let env: Double
                    if t < attack {
                        env = envFloor + (peakDouble - envFloor) * (t / attack)
                    } else {
                        let decayFrac = min(1.0, max(0.0, (t - attack) / decaySpan))
                        env = peakDouble * pow(envFloor / peakDouble, decayFrac)
                    }

                    mixBuffer[startSample + i] += Float(sample * env)
                }
            } else if kind == "noise" {
                let fKind = FilterKind(raw: op["filterType"] as? String) ?? .bandpass
                let f0 = min(max(doubleValue(op["freqStart"]) ?? 900, 40), 11_500)
                let f1 = min(max(doubleValue(op["freqEnd"]) ?? f0, 40), 11_500)
                let freqRatio = f1 / f0
                let q = doubleValue(op["q"]) ?? 1.4

                var filter = BiquadFilter()
                filter.configure(kind: fKind, freq: f0, q: q, sampleRate: sampleRate)

                let envFloor: Double = 0.0001
                let peakDouble = max(Double(gainPeak), 0.0002)
                let decaySpan = max(0.0005, duration - attack)
                let hasSweep = abs(freqRatio - 1.0) >= 0.001

                for i in 0..<actualLen {
                    let t = Double(i) / sampleRate
                    if hasSweep && (i & 31) == 0 {
                        let frac = min(1.0, t / duration)
                        filter.configure(
                            kind: fKind,
                            freq: f0 * pow(freqRatio, frac),
                            q: q,
                            sampleRate: sampleRate
                        )
                    }

                    rngState ^= rngState >> 12
                    rngState ^= rngState << 25
                    rngState ^= rngState >> 27
                    let randU = rngState &* 0x2545_F491_4F6C_DD1D
                    let white = (Double(randU >> 11) / Double(1 << 53)) * 2.0 - 1.0
                    let filtered = filter.process(white)

                    let env: Double
                    if t < attack {
                        env = envFloor + (peakDouble - envFloor) * (t / attack)
                    } else {
                        let decayFrac = min(1.0, max(0.0, (t - attack) / decaySpan))
                        env = peakDouble * pow(envFloor / peakDouble, decayFrac)
                    }

                    mixBuffer[startSample + i] += Float(filtered * env)
                }
            }
        }

        return encodePcmWav(samples: mixBuffer, sampleRate: UInt32(sampleRate))
    }

    private static func doubleValue(_ value: Any?) -> Double? {
        if let d = value as? Double, d.isFinite { return d }
        if let n = value as? NSNumber {
            let d = n.doubleValue
            return d.isFinite ? d : nil
        }
        return nil
    }

    private static func encodePcmWav(samples: [Float], sampleRate: UInt32) -> Data {
        let dataSize = UInt32(samples.count * 2)
        var data = Data(capacity: 44 + Int(dataSize))

        func appendLE<T: FixedWidthInteger>(_ val: T) {
            var le = val.littleEndian
            withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
        }

        data.append(contentsOf: "RIFF".utf8)
        appendLE(UInt32(36 + dataSize))
        data.append(contentsOf: "WAVE".utf8)
        data.append(contentsOf: "fmt ".utf8)
        appendLE(UInt32(16))
        appendLE(UInt16(1))
        appendLE(UInt16(1))
        appendLE(sampleRate)
        appendLE(sampleRate * 2)
        appendLE(UInt16(2))
        appendLE(UInt16(16))
        data.append(contentsOf: "data".utf8)
        appendLE(dataSize)

        for raw in samples {
            let scaled = tanhf(raw * masterGain) * 0.94
            let clamped = max(-1.0 as Float, min(1.0 as Float, scaled))
            let i16 = Int16((clamped * 32767.0).rounded())
            appendLE(i16)
        }

        return data
    }
}
