import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { parseCityGML, parseCityGMLAsync } from '../src/parser.js';

function parse(xml) {
  const previous = globalThis.DOMParser;
  globalThis.DOMParser = new JSDOM('').window.DOMParser;
  try {
    return parseCityGML(xml, 'attributes.gml');
  } finally {
    if (previous === undefined) delete globalThis.DOMParser;
    else globalThis.DOMParser = previous;
  }
}

const namespaces = `xmlns:core="http://www.opengis.net/citygml/3.0"
  xmlns:con="http://www.opengis.net/citygml/construction/3.0"
  xmlns:bldg="http://www.opengis.net/citygml/building/3.0"
  xmlns:gen="http://www.opengis.net/citygml/generics/3.0"
  xmlns:gml="http://www.opengis.net/gml/3.2"
  xmlns:xlink="http://www.w3.org/1999/xlink"`;

const attributeFixture = `<?xml version="1.0" encoding="UTF-8"?>
<CityModel ${namespaces}>
  <cityObjectMember>
    <bldg:Building gml:id="building-1">
      <creationDate>2026-01-01</creationDate>
      <externalReference>
        <ExternalReference>
          <targetResource>external-building</targetResource>
          <informationSystem>https://example.test/source</informationSystem>
        </ExternalReference>
      </externalReference>
      <genericAttribute>
        <gen:MeasureAttribute>
          <gen:name>primary_energy_demand</gen:name>
          <gen:value uom="kW.h/m2/a">354.5</gen:value>
        </gen:MeasureAttribute>
      </genericAttribute>
      <genericAttribute>
        <gen:BooleanAttribute>
          <gen:name>heated</gen:name>
          <gen:value>true</gen:value>
        </gen:BooleanAttribute>
      </genericAttribute>
      <area><QualifiedArea><area uom="m2">290.0</area><typeOfArea>grossFloorArea</typeOfArea></QualifiedArea></area>
      <area><QualifiedArea><area uom="m2">210.0</area><typeOfArea>usableAndLivingArea</typeOfArea></QualifiedArea></area>
      <boundary>
        <con:RoofSurface gml:id="roof-1">
          <area><QualifiedArea><area uom="m2">290.0</area><typeOfArea>grossFloorArea</typeOfArea></QualifiedArea></area>
          <area><QualifiedArea><area uom="m2">210.0</area><typeOfArea>usableAndLivingArea</typeOfArea></QualifiedArea></area>
          <genericAttribute>
            <gen:MeasureAttribute>
              <gen:name>diffuseRadMonth_01</gen:name>
              <gen:value uom="kWh">837.056</gen:value>
            </gen:MeasureAttribute>
          </genericAttribute>
          <genericAttribute>
            <gen:StringAttribute>
              <gen:name>source</gen:name>
              <gen:value xlink:href="https://example.test/solar">linked-source</gen:value>
            </gen:StringAttribute>
          </genericAttribute>
        </con:RoofSurface>
      </boundary>
    </bldg:Building>
  </cityObjectMember>
</CityModel>`;

test('keeps generic attribute sets as collapsible groups', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<CityModel ${namespaces}>
  <cityObjectMember>
    <bldg:Building gml:id="building-1">
      <core:genericAttribute>
        <gen:GenericAttributeSet>
          <gen:name>Pset_BuildingCommon</gen:name>
          <gen:genericAttribute>
            <gen:StringAttribute><gen:name>Reference</gen:name><gen:value>Project Information</gen:value></gen:StringAttribute>
          </gen:genericAttribute>
          <gen:genericAttribute>
            <gen:MeasureAttribute><gen:name>StoreyHeight</gen:name><gen:value uom="m">3.25</gen:value></gen:MeasureAttribute>
          </gen:genericAttribute>
        </gen:GenericAttributeSet>
      </core:genericAttribute>
    </bldg:Building>
  </cityObjectMember>
</CityModel>`;
  const building = parse(xml).objects.find((o) => o.type === 'Building');

  assert.deepEqual(building.attributes, []);
  assert.equal(building.attributeGroups.length, 1);
  assert.equal(building.attributeGroups[0].title, 'Pset_BuildingCommon');
  assert.equal(building.attributeGroups[0].collapsed, true);
  assert.deepEqual(building.attributeGroups[0].attributes, [
    { name: 'Reference', value: 'Project Information' },
    { name: 'StoreyHeight', value: '3.25 m' },
  ]);
});

test('preserves qualified areas, external references, and measure units', () => {
  const model = parse(attributeFixture);
  const building = model.objects.find((o) => o.type === 'Building');
  const roof = model.objects.find((o) => o.type === 'RoofSurface');

  assert.ok(building);
  assert.ok(roof);
  assert.deepEqual(building.attributes.find((a) => a.name === 'primary_energy_demand'), {
    name: 'primary_energy_demand', value: '354.5 kW.h/m2/a',
  });

  assert.deepEqual(building.attributeGroups.find((g) => g.title === 'ExternalReference').attributes, [
    { name: 'targetResource', value: 'external-building' },
    { name: 'informationSystem', value: 'https://example.test/source' },
  ]);
  assert.deepEqual(building.attributes.find((a) => a.name === 'heated'), {
    name: 'heated', value: 'true',
  });
  const buildingAreas = building.attributeGroups.filter((g) => g.title === 'QualifiedArea');
  assert.equal(buildingAreas.length, 2);
  assert.deepEqual(buildingAreas[0].attributes, [
    { name: 'area', value: '290.0 m2' },
    { name: 'typeOfArea', value: 'grossFloorArea' },
  ]);

  const areas = roof.attributeGroups.filter((g) => g.title === 'QualifiedArea');
  assert.equal(areas.length, 2);
  assert.deepEqual(areas.map((g) => g.attributes), [
    [
      { name: 'area', value: '290.0 m2' },
      { name: 'typeOfArea', value: 'grossFloorArea' },
    ],
    [
      { name: 'area', value: '210.0 m2' },
      { name: 'typeOfArea', value: 'usableAndLivingArea' },
    ],
  ]);
  assert.deepEqual(roof.attributes.find((a) => a.name === 'diffuseRadMonth_01'), {
    name: 'diffuseRadMonth_01', value: '837.056 kWh',
  });
  assert.equal(roof.attributes.find((a) => a.name === 'source').href, 'https://example.test/solar');
});

test('reads structured xAL addresses from CityGML 2.0 and 3.0 buildings', () => {
  const v2 = parse(`<?xml version="1.0" encoding="UTF-8"?>
<CityModel xmlns:core="http://www.opengis.net/citygml/2.0"
  xmlns:bldg="http://www.opengis.net/citygml/building/2.0"
  xmlns:gml="http://www.opengis.net/gml"
  xmlns:xAL="urn:oasis:names:tc:ciq:xsdschema:xAL:2.0">
  <core:cityObjectMember>
    <bldg:Building gml:id="building-v2">
      <bldg:address>
        <core:Address>
          <core:xalAddress>
            <xAL:AddressDetails>
              <xAL:Country><xAL:CountryName>Germany</xAL:CountryName>
                <xAL:Locality Type="Town"><xAL:LocalityName>Eggenstein-Leopoldshafen</xAL:LocalityName>
                  <xAL:Thoroughfare Type="Street">
                    <xAL:ThoroughfareNumber>1</xAL:ThoroughfareNumber>
                    <xAL:ThoroughfareName>Hermann-von-Helmholtz-Platz</xAL:ThoroughfareName>
                  </xAL:Thoroughfare>
                  <xAL:PostalCode><xAL:PostalCodeNumber>76344</xAL:PostalCodeNumber></xAL:PostalCode>
                </xAL:Locality>
              </xAL:Country>
            </xAL:AddressDetails>
          </core:xalAddress>
        </core:Address>
      </bldg:address>
    </bldg:Building>
  </core:cityObjectMember>
</CityModel>`);
  const v3 = parse(`<?xml version="1.0" encoding="UTF-8"?>
<CityModel xmlns:core="http://www.opengis.net/citygml/3.0"
  xmlns:bldg="http://www.opengis.net/citygml/building/3.0"
  xmlns:gml="http://www.opengis.net/gml/3.2"
  xmlns:xAL="urn:oasis:names:tc:ciq:xsdschema:xAL:2.0">
  <core:cityObjectMember>
    <bldg:Building gml:id="building-v3">
      <bldg:address>
        <core:Address gml:id="address-v3">
          <core:xalAddress>
            <xAL:Address>
              <xAL:Country><xAL:NameElement xAL:NameType="Name">Germany</xAL:NameElement></xAL:Country>
              <xAL:Locality Type="Town"><xAL:NameElement xAL:NameType="Name">Moosach</xAL:NameElement></xAL:Locality>
              <xAL:Thoroughfare Type="Street">
                <xAL:NameElement xAL:NameType="NameAndType">Am Hang</xAL:NameElement>
                <xAL:Number Type="Number">15</xAL:Number>
              </xAL:Thoroughfare>
              <xAL:PostCode><xAL:Identifier>85665</xAL:Identifier></xAL:PostCode>
            </xAL:Address>
          </core:xalAddress>
        </core:Address>
      </bldg:address>
    </bldg:Building>
  </core:cityObjectMember>
</CityModel>`);

  for (const [model, id] of [[v2, 'building-v2'], [v3, 'building-v3']]) {
    const building = model.objects.find((o) => o.id === id);
    const address = building.attributeGroups.find((group) => group.title === 'Address');
    assert.deepEqual(Object.fromEntries((address?.attributes || []).map((attribute) => [
      attribute.name, attribute.value,
    ])), {
      Country: 'Germany',
      Locality: id === 'building-v2' ? 'Eggenstein-Leopoldshafen' : 'Moosach',
      Street: id === 'building-v2' ? 'Hermann-von-Helmholtz-Platz' : 'Am Hang',
      'House number': id === 'building-v2' ? '1' : '15',
      'Postal code': id === 'building-v2' ? '76344' : '85665',
    });
  }
});

test('preserves repeated names, functions, usages, and addresses', () => {
  const model = parse(`<?xml version="1.0" encoding="UTF-8"?>
<CityModel xmlns:core="http://www.opengis.net/citygml/3.0"
  xmlns:bldg="http://www.opengis.net/citygml/building/3.0"
  xmlns:gml="http://www.opengis.net/gml/3.2"
  xmlns:xAL="urn:oasis:names:tc:ciq:xsdschema:xAL:2.0">
  <core:cityObjectMember>
    <bldg:Building gml:id="repeated-properties">
      <gml:name>Primary name</gml:name>
      <gml:name>Alternate name</gml:name>
      <bldg:function>1000</bldg:function>
      <bldg:function>2000</bldg:function>
      <bldg:usage>residential</bldg:usage>
      <bldg:usage>commercial</bldg:usage>
      <bldg:address>
        <core:Address><core:xalAddress><xAL:Address><xAL:Locality><xAL:NameElement>Town A</xAL:NameElement></xAL:Locality></xAL:Address></core:xalAddress></core:Address>
      </bldg:address>
      <bldg:address>
        <core:Address><core:xalAddress><xAL:Address><xAL:Locality><xAL:NameElement>Town B</xAL:NameElement></xAL:Locality></xAL:Address></core:xalAddress></core:Address>
      </bldg:address>
    </bldg:Building>
  </core:cityObjectMember>
</CityModel>`);
  const building = model.objects.find((o) => o.id === 'repeated-properties');

  assert.equal(building.name, 'Primary name, Alternate name');
  assert.deepEqual(building.attributes.filter((a) => a.name === 'name').map((a) => a.value), [
    'Primary name', 'Alternate name',
  ]);
  assert.deepEqual(building.attributes.filter((a) => a.name === 'function').map((a) => a.value), [
    '1000', '2000',
  ]);
  assert.deepEqual(building.attributes.filter((a) => a.name === 'usage').map((a) => a.value), [
    'residential', 'commercial',
  ]);
  assert.deepEqual(building.attributeGroups.filter((g) => g.title === 'Address').map((g) => g.attributes), [
    [{ name: 'Locality', value: 'Town A' }],
    [{ name: 'Locality', value: 'Town B' }],
  ]);
});

test('shows external references inlined in the property (3D City Database / CityGML 2.0)', () => {
  const model = parse(`<?xml version="1.0" encoding="UTF-8"?>
<CityModel xmlns:gml="http://www.opengis.net/gml"
  xmlns="http://www.opengis.net/citygml/2.0"
  xmlns:bldg="http://www.opengis.net/citygml/building/2.0"
  xmlns:gen="http://www.opengis.net/citygml/generics/2.0">
  <cityObjectMember>
    <bldg:Building gml:id="building-v2">
      <externalReference>
        <informationSystem>http://repository.gdi-de.org/schemas/adv/citygml/fdv/art.htm#_9100</informationSystem>
        <externalObject><name>DEBYvAAAAAAau9FA</name></externalObject>
      </externalReference>
    </bldg:Building>
  </cityObjectMember>
</CityModel>`);
  const building = model.objects.find((o) => o.id === 'building-v2');
  assert.deepEqual(building.attributeGroups.find((g) => g.title === 'ExternalReference')?.attributes, [
    { name: 'informationSystem', value: 'http://repository.gdi-de.org/schemas/adv/citygml/fdv/art.htm#_9100' },
    { name: 'externalObject.name', value: 'DEBYvAAAAAAau9FA' },
  ]);
});

test('async CityGML parsing reports monotonic progress and returns the parsed model', async () => {
  const previous = globalThis.DOMParser;
  globalThis.DOMParser = new JSDOM('').window.DOMParser;
  try {
    const progress = [];
    const model = await parseCityGMLAsync(attributeFixture, 'attributes.gml', {
      onProgress: (value) => progress.push(value),
    });
    assert.equal(model.objects.find((o) => o.type === 'Building')?.id, 'building-1');
    assert.ok(progress.length >= 4);
    assert.equal(progress[0], 0.02);
    assert.equal(progress.at(-1), 0.99);
    assert.ok(progress.every((value, i) => value >= 0 && value <= 1 && (!i || value >= progress[i - 1])));
  } finally {
    if (previous === undefined) delete globalThis.DOMParser;
    else globalThis.DOMParser = previous;
  }
});
