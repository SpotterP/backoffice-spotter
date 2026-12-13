import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ExerciseThumb } from './exercise-thumb';

describe('ExerciseThumb', () => {
  let fixture: ComponentFixture<ExerciseThumb>;
  const html = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [ExerciseThumb] }).compileComponents();
    fixture = TestBed.createComponent(ExerciseThumb);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Image falso: guarda las instancias para disparar onload/onerror a mano */
  const fakeImages = () => {
    const created: {
      src: string;
      crossOrigin: string;
      onload?: () => void;
      onerror?: () => void;
    }[] = [];
    vi.stubGlobal(
      'Image',
      class {
        crossOrigin = '';
        naturalWidth = 400;
        naturalHeight = 300;
        src = '';
        onload?: () => void;
        onerror?: () => void;
        constructor() {
          created.push(this);
        }
      },
    );
    return created;
  };

  const render = (url: string | null | undefined, type: 'IMAGE' | 'GIF' | null | undefined) => {
    fixture.componentRef.setInput('url', url);
    fixture.componentRef.setInput('type', type);
    fixture.componentRef.setInput('name', 'Plancha');
    fixture.detectChanges();
  };

  it('shows an empty placeholder instead of a photo when the exercise has no image', () => {
    render(null, null);
    expect(html().querySelector('img')).toBeNull();
    expect(html().querySelector('.thumb-empty')).not.toBeNull();
  });

  it('shows a small image with the exercise name as its alt text', () => {
    render('http://files/plancha.png', 'IMAGE');
    const img = html().querySelector('img') as HTMLImageElement;
    expect(img.src).toBe('http://files/plancha.png');
    expect(img.alt).toBe('Plancha');
    expect(html().querySelector('.thumb-empty')).toBeNull();
  });

  it('draws the first frame of a GIF so the list does not animate', () => {
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
      'data:image/png;base64,still',
    );
    vi.stubGlobal(
      'Image',
      class {
        crossOrigin = '';
        naturalWidth = 40;
        naturalHeight = 30;
        onload: (() => void) | null = null;
        onerror: (() => void) | null = null;
        set src(_: string) {
          queueMicrotask(() => this.onload?.());
        }
      },
    );

    render('http://files/plancha.gif', 'GIF');
    return fixture.whenStable().then(async () => {
      await Promise.resolve();
      fixture.detectChanges();
      expect(drawImage).toHaveBeenCalled();
      expect((html().querySelector('img') as HTMLImageElement).src).toBe(
        'data:image/png;base64,still',
      );
      vi.unstubAllGlobals();
    });
  });

  it('falls back to the GIF itself when its first frame cannot be read', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    render('http://files/plancha.gif', 'GIF');
    expect((html().querySelector('img') as HTMLImageElement).src).toBe('http://files/plancha.gif');
  });

  it('asks the file server for CORS so the first frame can be read', () => {
    const images = fakeImages();
    render('http://files/plancha.gif', 'GIF');
    expect(images[0].crossOrigin).toBe('anonymous');
  });

  it('keeps the animated GIF when the CORS load fails', () => {
    const images = fakeImages();
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
    } as unknown as CanvasRenderingContext2D);
    render('http://files/plancha.gif', 'GIF');
    images[0].onerror?.();
    fixture.detectChanges();

    expect(drawImage).not.toHaveBeenCalled();
    expect((html().querySelector('img') as HTMLImageElement).src).toBe('http://files/plancha.gif');
  });

  it('keeps the animated GIF when the canvas is tainted', () => {
    const images = fakeImages();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(() => {
      throw new DOMException('tainted', 'SecurityError');
    });
    render('http://files/plancha.gif', 'GIF');
    images[0].onload?.();
    fixture.detectChanges();

    expect((html().querySelector('img') as HTMLImageElement).src).toBe('http://files/plancha.gif');
  });

  it('ignores the first frame of a GIF that is no longer the one shown', () => {
    const images = fakeImages();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,old');
    render('http://files/a.gif', 'GIF');
    fixture.componentRef.setInput('url', 'http://files/b.gif');
    fixture.detectChanges();

    images[0].onload?.();
    fixture.detectChanges();
    expect((html().querySelector('img') as HTMLImageElement).src).toBe('http://files/b.gif');
  });
});
