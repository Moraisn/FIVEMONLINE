import dev_url from "./dev_url.ts";

export class Sound {
  private static clickSound = new Audio(dev_url("assets/sounds/click.mp3"));
  private static hoverSound = new Audio(dev_url("assets/sounds/hover.mp3"));
  private static notificationSound = new Audio(
    dev_url("assets/sounds/notification.mp3")
  );

  public static init() {
    this.clickSound.volume = 0.5;
    this.hoverSound.volume = 0.5;
  }

  private static play(sound: HTMLAudioElement) {
    // There is a little bug with the sound, when playing it multiple times in a row, it makes a weird noise
    // I need to fix it
    sound.pause();
    sound.currentTime = 0;
    void sound.play().catch((error: unknown) => {
      // Rapid navigation intentionally interrupts the previous hover/click sound.
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.warn("[VUI] Audio playback unavailable");
    });
  }

  public static click() {
    this.play(this.clickSound);
  }

  public static hover() {
    this.play(this.hoverSound);
  }

  public static notification() {
    this.play(this.notificationSound);
  }
}
