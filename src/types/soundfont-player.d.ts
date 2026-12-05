declare module "soundfont-player" {
  export interface SoundfontPlayOptions {
    gain?: number;
    attack?: number;
    decay?: number;
    sustain?: number;
    release?: number;
    duration?: number;
    loop?: boolean;
  }

  export interface SoundfontPlayer {
    play: (
      note: string | number,
      when?: number,
      options?: SoundfontPlayOptions,
    ) => SoundfontPlayer;
    stop: (when?: number) => unknown;
    connect: (destination: AudioNode) => SoundfontPlayer;
  }

  export interface SoundfontInstrumentOptions {
    soundfont?: "FluidR3_GM" | "MusyngKite";
    format?: "mp3" | "ogg";
    destination?: AudioNode;
    gain?: number;
  }

  export type SoundfontInstrumentLoader = (
    ac: BaseAudioContext,
    nameOrUrl: string,
    options?: SoundfontInstrumentOptions,
  ) => Promise<SoundfontPlayer>;

  const Soundfont: { instrument: SoundfontInstrumentLoader };
  export default Soundfont;
}
