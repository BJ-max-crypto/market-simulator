from io import StringIO
import pytest
from baseline import analyze, summarize, interval

HEADER = "customer_id,price_sensitivity,purchase_likelihood"

def test_limits():
    s = summarize([0,39,40,59,60,100])
    assert s["counts"] == [2,2,2]
    assert s["percent"] == [100/3]*3
    assert s["score"] == 298/6
    assert interval([0,100]) == [0,100]
    assert interval([12]*3) == [12,12]
    assert interval(list(range(30))) == interval(list(range(30)))

def test_validation_and_weighting():
    data = analyze(StringIO(HEADER + """
a,Low,100
b,High,0
c,High,50
a,High,10
,Low,30
d,Other,0
e,Low,101
f,Low,
g,Low,nan
h,Low,20,extra
"""))
    assert data["score"] == 50 and data["read"] == 10
    assert sum(data["dropped"].values()) == 7
    assert data["bins"] == [1,0,0,0,0,1,0,0,0,1]
    assert data["groups"][0]["share"] == 200/3
    assert data["gap"] is None and data["themes"] == []
    with pytest.raises(ValueError):
        analyze(StringIO("wrong\n"))
    with pytest.raises(ValueError):
        analyze(StringIO(HEADER+"\nx,Low,-1"))

@pytest.mark.parametrize("high,noise", [(80,False),(20,True)])
def test_ranking_and_keywords(high,noise):
    rows = [f'{g}{i},{g},{v},"cost, price"' for g,v,n in
            [('Medium',100,14),('High',high,15),('Low',20,15)] for i in range(n)]
    d = analyze(StringIO(HEADER+',objections\n'+'\n'.join(rows)))
    assert d["gap"]["noise"] == noise and d["gap"]["points"] == high-20
    assert [g["small"] for g in d["groups"]] == [False,False,True]
    assert d["themes"][0]["n"] == 44 and d["themes"][0]["percent"] == 100

def test_empty_and_single_groups():
    from results_source import CsvResultsSource
    from baseline import statistics
    with pytest.raises(ValueError):
        statistics([])
    with pytest.raises(ValueError):
        interval([])
    with pytest.raises(ValueError):
        summarize([])
    batch = CsvResultsSource(StringIO(HEADER+"\na,Low,40\nb,Medium,\n")).load()
    assert batch.rows[0].score == 40 and len(batch.rows) == 1
    result = statistics(batch.rows)
    assert result['bounds'] == [40,40]
    assert result['counts'] == [0,1,0]
    assert len(result['groups']) == 1 and result['groups'][0]['small']
    assert result['gap'] is None
