// 추천받은 책을 살 수 있는 교보문고의 검색 주소. 지도 패널과 책 페이지가 함께 쓴다.
/** 제목만으로는 『광장』처럼 다른 책이 섞이므로 저자를 함께 넣는다. */
export const shopLink = ({title, author}) => 'https://search.kyobobook.co.kr/search?keyword=' + encodeURIComponent(author ? `${title} ${author}` : title);
