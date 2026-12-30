// หน้าใบปะหน้าและใบแพ็ก: ปุ่มพิมพ์
document.documentElement.classList.add('js');
document.querySelector('[data-print]')?.addEventListener('click', () => print());
