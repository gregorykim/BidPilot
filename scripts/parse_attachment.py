"""Bounded, read-only parsing. No Excel formulas/macros or protected HWP decoding."""
import csv, io, json, math, os, re, shutil, subprocess, sys, zipfile
from pathlib import Path
from defusedxml import ElementTree as ET
MAX_ROWS=10000
MAX_BLOCKS=2000

def text(value):
    if value is None:return ''
    return re.sub(r'\s+',' ',str(value)).strip()[:2000]

def number(value):
    if isinstance(value,bool):return None
    if isinstance(value,(float,int)):return value if math.isfinite(value) else None
    s=str(value or '').strip().replace(',','')
    if re.fullmatch(r'\d+(?:\.\d+)?',s):return float(s)
    return None

def archive_guard(z):
    infos=z.infolist()
    if len(infos)>5000 or sum(i.file_size for i in infos)>100*1024*1024:raise ValueError('문서 압축 해제 크기 제한 초과')
    for i in infos:
        if i.flag_bits&1:raise ValueError('암호화된 문서는 처리하지 않습니다.')

def parse(path,name):
    magic=Path(path).open('rb').read(8);result={'format':'unknown','blocks':[],'tables':[],'warnings':[]}
    if magic.startswith(b'PK'):
        with zipfile.ZipFile(path) as z:
            archive_guard(z);names=z.namelist()
            if 'xl/workbook.xml' in names:
                from openpyxl import load_workbook
                result['format']='xlsx'
                # Extension-free cache filename: openpyxl accepts streams rather than suffix checks.
                wb=load_workbook(io.BytesIO(Path(path).read_bytes()),read_only=True,data_only=True,keep_links=False)
                try:
                    total=0
                    for ws in wb.worksheets:
                        if total>=MAX_ROWS:result['warnings'].append('전체 행 제한으로 일부 시트를 생략했습니다.');break
                        rows=[]
                        for row_no,row in enumerate(ws.iter_rows(max_row=min(ws.max_row,MAX_ROWS-total),max_col=min(ws.max_column,80)),1):
                            total+=1
                            cells=[{'cell':c.coordinate,'value':c.value if isinstance(c.value,(int,float,bool)) else text(c.value)} for c in row if c.value is not None]
                            if cells:rows.append({'row':row_no,'cells':cells})
                        result['tables'].append({'sheet':ws.title,'rows':rows})
                        if ws.max_row>len(rows) and total>=MAX_ROWS:result['warnings'].append('전체 행 제한에 도달했습니다.')
                finally:wb.close()
                return result
            if any(n.startswith('Contents/section') and n.endswith('.xml') for n in names):
                result['format']='hwpx';xml_names=sorted(n for n in names if n.startswith('Contents/section') and n.endswith('.xml'))
            elif 'word/document.xml' in names:result['format']='docx';xml_names=['word/document.xml']
            else:raise ValueError('지원하지 않는 ZIP 문서입니다.')
            for xml_name in xml_names:
                root=ET.fromstring(z.read(xml_name));count=0
                for p in root.iter():
                    if p.tag.rsplit('}',1)[-1]!='p':continue
                    value=text(''.join(t.text or '' for t in p.iter() if t.tag.rsplit('}',1)[-1]=='t'))
                    if value:count+=1;result['blocks'].append({'location':xml_name+' 문단 '+str(count),'text':value})
                    if len(result['blocks'])>=MAX_BLOCKS:break
            return result
    if magic.startswith(b'%PDF'):
        result['format']='pdf'
        if not shutil.which('pdftotext'):raise ValueError('PDF 추출기 pdftotext가 필요합니다.')
        output=subprocess.run(['pdftotext','-f','1','-l','80','-bbox-layout','-enc','UTF-8',path,'-'],capture_output=True,timeout=60)
        if output.returncode:raise ValueError('PDF 텍스트 추출 실패 (암호화·손상 여부 확인)')
        if len(output.stdout)>32*1024*1024:raise ValueError('PDF 텍스트 크기 제한 초과')
        root=ET.fromstring(output.stdout)
        for page_no,page in enumerate((e for e in root.iter() if e.tag.rsplit('}',1)[-1]=='page'),1):
            page_chars=0
            for line_no,line in enumerate((e for e in page.iter() if e.tag.rsplit('}',1)[-1]=='line'),1):
                words=[e for e in line.iter() if e.tag.rsplit('}',1)[-1]=='word'];value=text(' '.join(e.text or '' for e in words))
                if value:
                    page_chars+=len(value)
                    result['blocks'].append({'page':page_no,'location':str(page_no)+'쪽 '+str(line_no)+'행','text':value,'bbox':[float(line.attrib.get(k,0)) for k in ['xMin','yMin','xMax','yMax']]})
                if len(result['blocks'])>=MAX_BLOCKS:break
            if page_chars<20:result['warnings'].append(str(page_no)+'쪽: 텍스트 부족. 스캔·도형 수량은 확인되지 않았습니다.')
            if len(result['blocks'])>=MAX_BLOCKS:result['warnings'].append('PDF 블록 제한으로 나머지 페이지를 생략했습니다.');break
        result['warnings'].append('PDF는 텍스트·치수 표기만 추출합니다. 도형 개수·축척으로 길이를 자동 확정하지 않습니다.')
        return result
    if magic.startswith(b'\xd0\xcf\x11\xe0'):
        import olefile
        with olefile.OleFileIO(path) as ole:
            if ole.exists('FileHeader'):
                header=ole.openstream('FileHeader').read(256)
                flags=int.from_bytes(header[36:40],'little')
                if flags&((1<<1)|(1<<2)|(1<<4)|(1<<8)|(1<<9)|(1<<10)):raise ValueError('암호·배포 보호 한글 문서는 처리하지 않습니다.')
                command=Path(sys.executable).parent/'hwp5txt'
                if not command.exists():raise ValueError('한글 문서 추출기 pyhwp가 필요합니다.')
                output=subprocess.run([str(command),path],capture_output=True,timeout=60)
                if output.returncode:raise ValueError('한글 문서 텍스트 추출 실패')
                if len(output.stdout)>8*1024*1024:raise ValueError('한글 텍스트 크기 제한 초과')
                content=output.stdout.decode('utf-8','replace');result['format']='hwp'
                for index,line in enumerate(content.splitlines(),1):
                    if text(line) and text(line) not in ['<표>','<그림>']:result['blocks'].append({'location':'추출 문단 '+str(index)+' (페이지 정보 없음)','text':text(line)})
                    if len(result['blocks'])>=MAX_BLOCKS:break
                return result
        import xlrd
        wb=xlrd.open_workbook(path,on_demand=True);result['format']='xls'
        try:
            for ws in wb.sheets():
                rows=[]
                for i in range(min(ws.nrows,MAX_ROWS)):
                    cells=[{'cell':xlrd.formula.colname(j)+str(i+1),'value':ws.cell_value(i,j) if isinstance(ws.cell_value(i,j),(int,float,bool)) else text(ws.cell_value(i,j))} for j in range(min(ws.ncols,80)) if ws.cell_value(i,j)!='']
                    if cells:rows.append({'row':i+1,'cells':cells})
                result['tables'].append({'sheet':ws.name,'rows':rows})
        finally:wb.release_resources()
        return result
    if name.lower().endswith(('.csv','.txt')):
        raw=Path(path).read_bytes()
        try:content=raw.decode('utf-8-sig')
        except UnicodeDecodeError:content=raw.decode('cp949')
        if name.lower().endswith('.csv'):
            rows=[]
            for i,row in enumerate(csv.reader(io.StringIO(content))):
                if i>=MAX_ROWS:break
                rows.append({'row':i+1,'cells':[{'cell':str(j+1)+':'+str(i+1),'value':v} for j,v in enumerate(row[:80])]})
            result['tables']=[{'sheet':'CSV','rows':rows}];result['format']='csv'
        else:result['format']='text';result['blocks']=[{'location':'행 '+str(i+1),'text':text(line)} for i,line in enumerate(content.splitlines()[:MAX_BLOCKS]) if text(line)]
        return result
    raise ValueError('지원하지 않는 파일 형식입니다. XLSX/XLS/CSV/PDF/HWP/HWPX/DOCX를 지원합니다.')

if __name__=='__main__':
    try:
        result=parse(sys.argv[1],sys.argv[2]);print(json.dumps(result,ensure_ascii=False,allow_nan=False,default=str))
    except Exception as e:
        print(json.dumps({'error':str(e)[:300]},ensure_ascii=False));sys.exit(1)
