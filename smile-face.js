(() => {
  // All geometry uses the reference image's 248 × 248 coordinate system.
  const face = {
    leftEye: "M 82 81 C 77 82 76 91 77 99 C 77 105 79 109 82 108 C 87 107 89 98 89 91 C 89 85 86 79 82 81 Z",
    rightEye: "M 164 81 C 159 81 157 90 157 98 C 157 104 159 107 163 106 C 168 106 170 97 170 89 C 170 83 168 79 164 81 Z",
    mouth: "M 49 140 Q 49.5 136.5 52 135.5 Q 53.5 134.8 55 135.8 Q 56 134.8 57.5 135.7 Q 59.5 137 61 140 L 64 145 L 68 151 L 72 157 L 77 163 L 83 168 L 90 173 L 97 177 L 105 180 L 113 182 L 121 183 L 128 184 L 135 183 L 140 183 L 145 180 L 151 175 L 156 170 L 161 164 L 166 158 L 170 151 L 174 145 L 178 138 L 181 132 L 185 129 L 189 127 L 192 127",
    mouthWidth: 5.7,
    edgeBlur: 0.4,
    roughness: 1.15,
  };

  class SmileFace extends HTMLElement {
    static get observedAttributes() {
      return ["size", "color", "stroke-width", "blur", "roughness", "label"];
    }

    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.shadowRoot.innerHTML = `
        <style>
          :host {
            display: inline-block;
            width: var(--smile-size, 248px);
            aspect-ratio: 1;
            color: var(--smile-color, #090b09);
          }
          svg { display: block; width: 100%; height: 100%; overflow: visible; }
          .eye { fill: currentColor; }
          .mouth {
            fill: none;
            stroke: currentColor;
            stroke-linecap: round;
            stroke-linejoin: round;
          }
        </style>
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 248 248" aria-hidden="true" focusable="false">
          <defs>
            <filter id="soft-edge" x="-15%" y="-15%" width="130%" height="130%" color-interpolation-filters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency="0.18" numOctaves="2" seed="12" result="grain"></feTurbulence>
              <feDisplacementMap in="SourceGraphic" in2="grain" scale="${face.roughness}" xChannelSelector="R" yChannelSelector="G"></feDisplacementMap>
              <feGaussianBlur stdDeviation="${face.edgeBlur}"></feGaussianBlur>
            </filter>
          </defs>
          <g filter="url(#soft-edge)">
            <path class="eye" d="${face.leftEye}"></path>
            <path class="eye" d="${face.rightEye}"></path>
            <path class="mouth" d="${face.mouth}"></path>
          </g>
        </svg>
      `;
    }

    connectedCallback() {
      this.update();
    }

    attributeChangedCallback() {
      this.update();
    }

    update() {
      const size = Number(this.getAttribute("size"));
      const width = Number(this.getAttribute("stroke-width"));
      const color = this.getAttribute("color");
      const roughnessAttribute = this.getAttribute("roughness");
      const roughness = roughnessAttribute === null ? face.roughness : Number(roughnessAttribute);
      this.shadowRoot.querySelector("feDisplacementMap").setAttribute(
        "scale", Number.isFinite(roughness) && roughness >= 0 ? roughness : face.roughness
      );
      const blurAttribute = this.getAttribute("blur");
      const blur = blurAttribute === null ? face.edgeBlur : Number(blurAttribute);
      this.shadowRoot.querySelector("feGaussianBlur").setAttribute(
        "stdDeviation", Number.isFinite(blur) && blur >= 0 ? blur : face.edgeBlur
      );
      this.style.setProperty("--smile-size", `${size > 0 ? size : 248}px`);
      if (color && CSS.supports("color", color)) {
        this.style.setProperty("--smile-color", color);
      } else {
        this.style.removeProperty("--smile-color");
      }
      this.shadowRoot.querySelector(".mouth").setAttribute(
        "stroke-width", width > 0 ? width : face.mouthWidth
      );
      this.setAttribute("role", "img");
      this.setAttribute("aria-label", this.getAttribute("label") || "手绘笑脸");
    }
  }

  if (!customElements.get("smile-face")) {
    customElements.define("smile-face", SmileFace);
  }
})();
