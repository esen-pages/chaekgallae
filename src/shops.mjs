// 추천받은 책을 빌리거나 살 수 있는 곳의 검색 주소. 지도 패널과 책 페이지가 함께 쓴다.
/** 제목만으로는 『광장』처럼 다른 책이 섞이므로 저자를 함께 넣는다. */
export function bookLinks({title, author}) {
  const q = encodeURIComponent(author ? `${title} ${author}` : title);
  return [
    {name: '국립중앙도서관', url: 'https://www.nl.go.kr/NL/contents/search.do?pageNum=1&pageSize=10&srchTarget=total&kwd=' + q},
    {name: '교보문고', url: 'https://search.kyobobook.co.kr/search?keyword=' + q},
    {name: '알라딘', url: 'https://www.aladin.co.kr/search/wsearchresult.aspx?SearchTarget=Book&SearchWord=' + q},
  ];
}
